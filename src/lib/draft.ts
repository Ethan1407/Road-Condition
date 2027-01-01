// 封路草稿的格式與審核規則。瀏覽器和伺服器端共用，所以不能用到 fs。
import type { Position } from "geojson";
import { z } from "zod";
import { HISTORY_START } from "./config.ts";
import { allTimes, recursOn } from "./closures.ts";
import { countyAt } from "./county-at.ts";
import { access, cities, closureSchema, date, geometry, hm, id, iso, severity, source, type Closure } from "./schema.ts";
import { addDays, isoDate, ms, toIso } from "./time.ts";

const blank = z.union([iso, z.literal("")]), win = z.strictObject({ start: blank, end: blank });
/** 填到一半也要能存，所以不檢查先後順序；核准時由 closureSchema 檢查 */
const daily = z.strictObject({ from: date, until: date.nullable(), weekdays: z.array(z.number().int().min(0).max(6)).min(1).optional(), extra: z.array(date).min(1).optional(), except: z.array(date).min(1).optional(), closed: z.array(z.strictObject({ start: hm, end: hm })).min(1) }).optional();
const draftSegment = z.strictObject({
  name: z.string(), geometry: geometry.nullable(),
  /** 程式對到的幾條可能路線，由使用者選 */
  candidates: z.array(z.strictObject({ label: z.string().max(100), geometry, /** 沒寫就是精確 */ extent: z.enum(["exact", "approximate"]).optional() })).max(10).optional(),
  /** 為什麼對不到，或哪裡不確定 */
  problem: z.string().max(300).optional(),
  extent: z.enum(["exact", "approximate"]), level: z.enum(["ground", "bridge", "elevated", "riverside", "tunnel", "unknown"]), direction: z.enum(["both", "forward", "backward", "unknown"]),
  severity: severity.optional(), bicycleAccess: access.optional(), windows: z.array(win).min(1).optional(), daily,
});
export const draftSchema = z.strictObject({
  /** 抽取所需的短片段。repo 是公開的，不能放全文、姓名或電話 */
  excerpt: z.string().max(1000, "片段最多 1000 字，不能貼公告全文").optional(),
  issues: z.array(z.string().max(300)),
  closure: z.strictObject({
    id, eventId: id.optional(), title: z.string().max(100), category: z.enum(["race", "event", "riverside", "roadwork", "mountain", "floodgate"]),
    status: z.enum(["confirmed", "estimated", "cancelled"]), basis: z.enum(["government", "organizer", "route"]), severity, bicycleAccess: access,
    windows: z.array(win), daily,
    segments: z.array(draftSegment), city: cities,
    sources: z.array(source.extend({ readFrom: z.array(z.enum(["text", "image"])).min(1).optional() })),
    rainPolicy: z.string().max(100).optional(), supersedes: z.array(id).optional(), aliases: closureSchema.shape.aliases, notDuplicates: closureSchema.shape.notDuplicates, related: closureSchema.shape.related, notes: z.string().max(500).optional(),
  }),
});
export type DraftFile = z.infer<typeof draftSchema>;
export type DraftSegment = DraftFile["closure"]["segments"][number];

/** 去掉草稿專用欄位，轉成正式格式。不完整時 success 為 false */
export function toClosure(d: DraftFile, verifiedAt?: string) {
  const segments = d.closure.segments.map((s) => { const { candidates, problem, ...rest } = s; void candidates; void problem; return rest; });
  return closureSchema.safeParse({ ...d.closure, title: d.closure.title.trim(), segments, supersedes: d.closure.supersedes?.length ? d.closure.supersedes : undefined, ...(verifiedAt ? { verification: "verified", verifiedAt } : { verification: "unverified" }) });
}
export function toDraft(c: Closure): DraftFile { const { verification, verifiedAt, ...closure } = c; void verification; void verifiedAt; return { issues: [], closure }; }

const allWindows = (d: DraftFile) => [...d.closure.windows, ...d.closure.segments.flatMap((s) => s.windows ?? [])].filter((w) => w.start && w.end);
export function firstDate(d: DraftFile): string | null {
  return [...allWindows(d).map((w) => isoDate(w.start)), ...allTimes(d.closure).rules.map((r) => r.from)].sort()[0] ?? null;
}
/** 今天或明天有封閉時段 */
export function dueSoon(d: DraftFile, today: string): boolean {
  if (d.closure.status === "cancelled") return false;
  const tomorrow = addDays(today, 1);
  return allWindows(d).some((w) => isoDate(w.start) <= tomorrow && isoDate(toIso(ms(w.end) - 1)) >= today) || allTimes(d.closure).rules.some((r) => recursOn(r, today) || recursOn(r, tomorrow));
}

const vertices = (g: NonNullable<DraftSegment["geometry"]>): Position[] => (g.type === "LineString" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat(2) : g.coordinates.flat());
export type Inspection = { blocking: string[]; warnings: string[] };
/** blocking 有任何一項就不能核准；warnings 只提醒 */
export function inspect(d: DraftFile, o: { today: string }): Inspection {
  const c = d.closure, blocking: string[] = [], warnings: string[] = [], latest = addDays(o.today, 550);
  if (!c.title.trim()) blocking.push("沒有名稱");
  if (!c.windows.length && !c.daily && !(c.segments.length && c.segments.every((s) => s.windows || s.daily))) blocking.push("沒有封閉時間");
  const times = (list: { start: string; end: string }[], who: string) => {
    for (const w of list) {
      if (!w.start || !w.end) { blocking.push(`${who}時間沒有填完`); continue; }
      const a = isoDate(w.start), b = isoDate(w.end), days = Math.round((ms(w.end) - ms(w.start)) / 86_400_000);
      if (ms(w.end) <= ms(w.start)) blocking.push(`${who}結束時間必須晚於開始時間`);
      else if (b < HISTORY_START || a > latest) blocking.push(`${who}日期不合理（${a}）`);
      else if (days > 7) warnings.push(`${who}連續封閉 ${days} 天，請確認不是每天固定時段`);
    }
  };
  times(c.windows, "");
  for (const r of allTimes(c).rules) {
    if (r.from > latest || (r.until ?? latest) < HISTORY_START) blocking.push(`每日管制的日期不合理（${r.from}）`);
    if (r.until && r.until < r.from) blocking.push("每日管制的結束日必須晚於開始日");
    if (r.closed.some((w) => w.end <= w.start)) blocking.push("每日管制的結束時間必須晚於開始時間；跨午夜請分成兩段");
  }
  if (!c.segments.length) blocking.push("沒有路段");
  c.segments.forEach((s, i) => {
    const name = s.name.trim() ? `「${s.name.trim()}」` : `第 ${i + 1} 個路段`;
    if (!s.name.trim()) blocking.push(`${name}沒有名稱`);
    if (!s.geometry) blocking.push(`${name}還沒有路線`);
    else if (!vertices(s.geometry).some((p) => countyAt(p, 300))) blocking.push(`${name}不在台灣的縣市範圍內`);
    else if (s.extent === "approximate") warnings.push(`${name}是概略範圍`);
    if (s.windows) times(s.windows, name);
  });
  if (!c.city.length) blocking.push("沒有選縣市");
  if (!c.sources.length) blocking.push("沒有資料來源");
  if (c.status === "confirmed" && c.basis !== "government") blocking.push("只有政府公告可以標成「已公告」");
  if (!blocking.length) { const r = toClosure(d); if (!r.success) blocking.push(z.prettifyError(r.error)); }
  return { blocking, warnings };
}
export type Confidence = "high" | "medium" | "low";
export function confidence(d: DraftFile, today: string): Confidence {
  const r = inspect(d, { today });
  return r.blocking.length ? "low" : r.warnings.length || d.issues.length || d.closure.segments.some((s) => s.problem) ? "medium" : "high";
}

const pairs = (s: string) => { const t = s.replaceAll("臺", "台").replace(/[\s\d（）()－-]/g, ""); return new Set([...t].slice(1).map((c, i) => t[i] + c)); };
function alike(a: string, b: string): boolean { const x = pairs(a), y = pairs(b); return [...x].filter((p) => y.has(p)).length >= 0.5 * Math.min(x.size, y.size) && x.size > 0 && y.size > 0; }
/** 可能是同一件事的已核准封路：來源相同，或日期重疊而且名稱相近 */
export function similarTo(d: DraftFile, approved: Closure[]): Closure[] {
  const urls = new Set(d.closure.sources.map((s) => s.url).filter((u) => !u.startsWith("https://data.gov.tw/dataset/"))) /* 整個資料集共用一個網址 */, w = allWindows(d);
  const overlaps = (c: Closure) => [...c.windows, ...c.segments.flatMap((s) => s.windows ?? [])].some((x) => w.some((y) => ms(x.start) < ms(y.end) && ms(y.start) < ms(x.end)));
  return approved.filter((c) => c.id !== d.closure.id && (c.sources.some((s) => urls.has(s.url)) || (overlaps(c) && alike(c.title, d.closure.title))));
}
export function newDraft(newId: string, today: string): DraftFile {
  void today;
  return { issues: [], closure: { id: newId, title: "", category: "roadwork", status: "confirmed", basis: "government", severity: "unknown", bicycleAccess: "unknown", windows: [{ start: "", end: "" }], segments: [], city: [], sources: [] } };
}
