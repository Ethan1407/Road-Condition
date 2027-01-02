import { z } from "zod";
import { COUNTY_CODES, COUNTY_NAMES } from "./counties.ts";
import { isDate } from "./time.ts";

export const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/, "時間必須是帶 +08:00 的 ISO 8601").refine((s) => !Number.isNaN(Date.parse(s)) && isDate(s.slice(0, 10)), "不是有效的時間");
export const date = z.string().refine(isDate, "日期必須是 YYYY-MM-DD");
export const hm = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "時間必須是 HH:mm");
const url = z.url({ protocol: /^https?$/ });
export const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id 只能用小寫英數和連字號");
const win = z.strictObject({ start: iso, end: iso }).refine((w) => Date.parse(w.end) > Date.parse(w.start), "結束必須晚於開始");

const pos = z.tuple([z.number().min(118).max(123), z.number().min(21).max(27)]); // 臺灣範圍，順便抓出經緯度寫反
const line = z.array(pos).min(2);
const ring = z.array(pos).min(4).refine((r) => r[0]![0] === r.at(-1)![0] && r[0]![1] === r.at(-1)![1], "多邊形必須閉合");
export const geometry = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("LineString"), coordinates: line }),
  z.strictObject({ type: z.literal("MultiLineString"), coordinates: z.array(line).min(1) }),
  z.strictObject({ type: z.literal("Polygon"), coordinates: z.array(ring).min(1) }),
  z.strictObject({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(ring).min(1)).min(1) }),
]);
export const severity = z.enum(["full", "partial", "unknown"]);
/** walk：公告寫明只能牽行 */
export const access = z.enum(["closed", "walk", "open", "unknown"]);
/** 重複的管制：沒寫 weekdays 就是每天。extra 是星期以外也要管制的日子（例如國定假日），except 是例外不管制的日子 */
export const daily = z.strictObject({
  from: date, until: date.nullable(),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).optional(), extra: z.array(date).min(1).optional(), except: z.array(date).min(1).optional(),
  closed: z.array(z.strictObject({ start: hm, end: hm }).refine((w) => w.end > w.start, "結束必須晚於開始")).min(1),
}).refine((d) => !d.until || d.until >= d.from, "結束日必須晚於開始日").refine((d) => [...(d.extra ?? []), ...(d.except ?? [])].every((x) => x >= d.from && (!d.until || x <= d.until)), "例外日期要在起訖日期之間");
export type Daily = z.infer<typeof daily>;
export const cities = z.array(z.enum(COUNTY_CODES));
export const source = z.strictObject({ name: z.string().min(1), url, publishedAt: z.union([iso, date]).optional(), fetchedAt: iso });

export const closureSchema = z.strictObject({
  id,
  eventId: id.optional(),
  title: z.string().min(1),
  category: z.enum(["race", "event", "riverside", "roadwork", "mountain", "floodgate"]),
  status: z.enum(["confirmed", "estimated", "cancelled"]),
  basis: z.enum(["government", "organizer", "route"]),
  severity,
  bicycleAccess: access,
  windows: z.array(win),
  daily: daily.optional(),
  segments: z.array(z.strictObject({
    name: z.string().min(1), geometry,
    extent: z.enum(["exact", "approximate"]),
    level: z.enum(["ground", "bridge", "elevated", "riverside", "tunnel", "unknown"]),
    direction: z.enum(["both", "forward", "backward", "unknown"]),
    severity: severity.optional(), bicycleAccess: access.optional(),
    /** 這個路段自己的時間；有寫就不看整筆的 windows 和 daily */
    windows: z.array(win).min(1).optional(), daily: daily.optional(),
  })).min(1),
  city: cities.min(1),
  sources: z.array(source.extend({ readFrom: z.array(z.enum(["text", "image"])).min(1).optional() })).min(1),
  rainPolicy: z.string().optional(),
  /** 公告寫明結束時間之後還要看路況才決定開放 */
  reopenUnsure: z.boolean().optional(),
  /** 不是每天都封，符合這個條件才封，例如「路面結冰或積雪時」 */
  conditional: z.string().min(2).max(40).optional(),
  supersedes: z.array(id).optional(),
  /** 合併掉的重複封路的 id，舊的分享連結會打開這一筆 */
  aliases: z.array(id).min(1).optional(),
  /** 人工確認過不是重複的封路，重複檢查不再提醒 */
  notDuplicates: z.array(id).min(1).optional(),
  /** 刻意分開、要互相對照的封路 */
  related: z.array(z.strictObject({ id, text: z.string().min(1).max(60) })).min(1).optional(),
  verification: z.enum(["verified", "unverified", "live"]),
  verifiedAt: iso.optional(),
  notes: z.string().optional(),
}).superRefine((c, ctx) => {
  const bad = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
  if (!c.windows.length && !c.daily && !c.segments.every((s) => s.windows || s.daily)) bad("windows 和 daily 至少要有一個", "windows");
  if (c.status === "confirmed" && c.basis !== "government") bad("只有政府公告可以標成 confirmed", "status");
  if (c.verification === "verified" && !c.verifiedAt) bad("已審核的資料必須有 verifiedAt", "verifiedAt");
});

export const eventSchema = z.strictObject({
  id,
  name: z.string().min(1),
  sport: z.enum(["cycling", "running", "triathlon", "other"]),
  startDate: date, endDate: date.optional(),
  /** 合併掉的重複資料的 id，舊網址會轉到這一筆 */
  aliases: z.array(id).optional(),
  /** 來源的日期互相矛盾，又查不到主辦單位說明時，寫另一個來源的日期 */
  otherDate: date.optional(),
  previousDates: z.array(z.strictObject({ startDate: date, changedAt: iso })).optional(),
  startTime: hm.optional(),
  venue: z.strictObject({ name: z.string().min(1), city: z.enum(COUNTY_NAMES).optional(), lat: z.number().min(21).max(27).optional(), lng: z.number().min(118).max(123).optional() }),
  distances: z.array(z.string().min(1)),
  organizer: z.string().optional(),
  registration: z.strictObject({ url: url.optional(), opensAt: iso.optional(), closesAt: iso.optional(), soldOut: z.boolean().optional(), /** 來源寫已截止，但沒有寫日期 */ closed: z.boolean().optional() }),
  officialUrl: url.optional(),
  status: z.enum(["scheduled", "postponed", "cancelled"]),
  closureStatus: z.enum(["announced", "estimated", "not_announced", "none"]),
  /** 往年同一場賽事的管制，只當參考：不畫在地圖上，也不算進路線檢查的結果 */
  pastClosures: z.array(z.strictObject({ year: z.number().int().min(2015).max(2100), text: z.string().min(1).max(400), source })).min(1).optional(),
  /** 今年還沒公布的欄位，往年同一場的時間、距離或地點。只當參考，不算今年的資料 */
  pastEdition: z.strictObject({ year: z.number().int().min(2015).max(2100), text: z.string().min(1).max(200), source }).optional(),
  sources: z.array(source).min(1),
}).refine((e) => !e.endDate || e.endDate >= e.startDate, { message: "結束日必須晚於開始日", path: ["endDate"] });

export type Closure = z.infer<typeof closureSchema>;
export type Segment = Closure["segments"][number];
export type SportsEvent = z.infer<typeof eventSchema>;
