// TDX 預告性道路事件 → 封路草稿。欄位依官方規格（道路事件 v1）。路線一律由人確認。
import { createHash } from "node:crypto";
import type { DraftFile } from "../../src/lib/draft.ts";
import type { LngLat } from "../../src/lib/gpx.ts";
import { isoDate, ms, toIso } from "../../src/lib/time.ts";
import { cityOf, isFast, parseTimes, scrub } from "./pbs.ts";

export const TDX = "https://tdx.transportdata.tw", LIMIT = 1000;
export const TDX_SOURCES = [
  { id: "tdx-taipei", name: "TDX 道路事件（臺北市）", path: "City/Taipei", city: "taipei" }, { id: "tdx-newtaipei", name: "TDX 道路事件（新北市）", path: "City/NewTaipei", city: "new_taipei" },
  { id: "tdx-taoyuan", name: "TDX 道路事件（桃園市）", path: "City/Taoyuan", city: "taoyuan" }, { id: "tdx-highway", name: "TDX 道路事件（省道）", path: "Highway", city: null },
  // 2026-12-31 查官方規格：預告性事件只有這 13 個縣市（高雄只有即時事件，其他縣市都沒有）
  { id: "tdx-taichung", name: "TDX 道路事件（臺中市）", path: "City/Taichung", city: "taichung" }, { id: "tdx-tainan", name: "TDX 道路事件（臺南市）", path: "City/Tainan", city: "tainan" }, { id: "tdx-keelung", name: "TDX 道路事件（基隆市）", path: "City/Keelung", city: "keelung" },
  { id: "tdx-miaoli", name: "TDX 道路事件（苗栗縣）", path: "City/MiaoliCounty", city: "miaoli" }, { id: "tdx-yunlin", name: "TDX 道路事件（雲林縣）", path: "City/YunlinCounty", city: "yunlin" }, { id: "tdx-chiayi", name: "TDX 道路事件（嘉義縣）", path: "City/ChiayiCounty", city: "chiayi" }, { id: "tdx-chiayi-city", name: "TDX 道路事件（嘉義市）", path: "City/Chiayi", city: "chiayi_city" },
  { id: "tdx-pingtung", name: "TDX 道路事件（屏東縣）", path: "City/PingtungCounty", city: "pingtung" }, { id: "tdx-yilan", name: "TDX 道路事件（宜蘭縣）", path: "City/YilanCounty", city: "yilan" }, { id: "tdx-kinmen", name: "TDX 道路事件（金門縣）", path: "City/KinmenCounty", city: "kinmen" },
] as const;
/** 每個來源隔天抓一次：每月約 217 次，加上即時備援每 2 小時一次（372 次），留在 800 次以內 */
export const tdxToday = (day: string): TdxSource[] => { const n = Math.round(Date.parse(day) / 86_400_000); return TDX_SOURCES.filter((_, i) => (i + n) % 2 === 0); };
export type TdxSource = (typeof TDX_SOURCES)[number];
type Road = { Road?: string | null; SectionStart?: string | null; SectionEnd?: string | null };
/** 只列用得到的欄位，來源可能少給 */
export type TdxEvent = {
  EventID?: string | null; EventTitle?: string | null; Description?: string | null; EventType?: number; EffectiveTime?: string | null; ExpireTime?: string | null; Positions?: string | null; Geometry?: string | null; WebURL?: string | null; Source?: string | null; PublishTime?: string | null;
  Location?: { FreeExpressHighway?: (Road & { StartKM?: string | null; EndKM?: string | null }) | null; CityRoad?: { Roadways?: Road[] | null } | null; Other?: string | null } | null;
  Impact?: { Description?: string | null; Severity?: number; Regulations?: number[] | null; Duration?: { OccurType?: number | null; StartTime?: string | null; EndTime?: string | null } | null } | null;
};
/** 每月用量：到 80% 就停。month 是臺灣時間的年月 */
export type Usage = { month: string; calls: number };
export const usageOf = (u: Usage | undefined, now: number): Usage => { const month = isoDate(toIso(now)).slice(0, 7); return u?.month === month ? u : { month, calls: 0 }; };
/** 只算資料查詢。每次執行另外要一次通行碼（每月約 403 次），就算平臺也把它算進去，合計約 992 次仍在上限內 */
export const mayCall = (u: Usage, n: number) => u.calls + n <= LIMIT * 0.8;

/** WKT 的點、線 → 座標。其他形式不處理 */
export function wktLines(s: string | null | undefined): LngLat[][] {
  const m = /^\s*(?:SRID=\d+;)?\s*(POINT|LINESTRING|MULTILINESTRING)\s*Z?\s*\((.*)\)\s*$/is.exec(s ?? ""); if (!m) return [];
  const lines = (m[1]!.toUpperCase() === "MULTILINESTRING" ? m[2]!.split(/\)\s*,\s*\(/) : [m[2]!]).map((l) => l.replace(/[()]/g, "").split(",").map((p) => p.trim().split(/\s+/).map(Number)).map(([x, y]): LngLat => [+x!.toFixed(5), +y!.toFixed(5)]));
  return lines.every((l) => l.every(([x, y]) => x > 118 && x < 123 && y > 21 && y < 27)) ? lines : [];
}
/** 沒寫時區的當成臺灣時間 */
const time = (s: string | null | undefined) => { const t = Date.parse(!s ? "" : /^\d{4}-\d\d-\d\d$/.test(s) ? `${s}T00:00:00+08:00` : /T.*(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(" ", "T")}+08:00`); return Number.isFinite(t) ? toIso(t) : undefined; }, clock = (s: string | null | undefined) => /(?:^|T)([01]\d|2[0-3]):([0-5]\d)/.exec(s ?? "")?.slice(1).join(":");

export function tdxDraft(e: TdxEvent, s: TdxSource, today: string, fetchedAt: string): DraftFile | { skip: string } {
  if (![2, 4, 7].includes(e.EventType ?? 0)) return { skip: "事故、壅塞、天氣等" };
  const body = scrub([e.Description, e.Impact?.Description].filter(Boolean).join("\n").replace(/<[^>]*>/g, " ")), roads = [...(e.Location?.CityRoad?.Roadways ?? []), ...(e.Location?.FreeExpressHighway ? [e.Location.FreeExpressHighway] : [])].filter((r) => r.Road), rules = e.Impact?.Regulations ?? [];
  const title = scrub(e.EventTitle ?? "").slice(0, 60) || `${roads[0]?.Road ?? "道路"}${e.EventType === 2 ? "施工" : "管制"}`; if (!e.EventID) return { skip: "沒有事件代碼" };
  if (!rules.some((r) => r === 1 || r === 2) && e.Impact?.Severity !== 2 && !/封閉|封路|管制|禁止|改道/.test(title + body)) return { skip: "沒有封閉或管制" };
  if (isFast(title) || (roads.length > 0 && roads.every((r) => isFast(r.Road!)))) return { skip: "汽車專用道路" };
  const from = time(e.EffectiveTime), to = time(e.ExpireTime); if (to && ms(to) <= ms(`${today}T00:00:00+08:00`)) return { skip: "已結束" };
  const shape = wktLines(e.Geometry).filter((l) => l.length > 1), at = wktLines(e.Positions)[0]?.[0] ?? shape[0]?.[0]; if (s.city === null && !at) return { skip: "省道事件沒有座標，無法判斷縣市" }; if (at && !cityOf(at).length) return { skip: "座標不在台灣" };
  // 時間：先用文字裡寫明的時段，再用來源的欄位；只有起訖日期而沒有每天時段時留白，不當成整段封閉
  const base = from ? isoDate(from) : today, read = parseTimes(body, base), d = e.Impact?.Duration, a = clock(d?.StartTime), b = clock(d?.EndTime); let windows = "windows" in read ? read.windows : [], daily: DraftFile["closure"]["daily"], note = "時間是程式從文字讀出，請對照片段";
  if (!windows.length && from) {
    if (d?.OccurType === 1 && a && b && a !== b) { daily = { from: base, until: to ? isoDate(to) : null, closed: a < b ? [{ start: a, end: b }] : [...(b > "00:00" ? [{ start: "00:00", end: b }] : []), { start: a, end: "24:00" }] }; note = a < b ? "每天的時段來自 TDX 欄位，請對照片段" : "每天的時段跨午夜，第一天凌晨和最後一天的晚上可能不封，請對照片段"; }
    else if (d?.OccurType === 0 && to && ms(to) > ms(from) && ms(to) - ms(from) <= 7 * 86_400_000) { windows = [{ start: from, end: to }]; note = "時間來自 TDX 欄位，請對照片段"; }
    else note = `來源只寫 ${base} 到 ${to ? isoDate(to) : "未定"}，沒有清楚的封閉時段，請對照片段填寫`;
  }
  const where = roads.map((r) => (r.SectionStart && r.SectionEnd ? `${r.Road}(${r.SectionStart}至${r.SectionEnd})` : r.Road!)), km = e.Location?.FreeExpressHighway, extra = [...(where.length ? [`路段:${where.join("。")}`] : []), ...(km?.StartKM ? [`里程:${km.StartKM} 至 ${km.EndKM ?? km.StartKM}`] : [])];
  const excerpt = [title, body.slice(0, 700), ...extra].filter(Boolean).join("\n").slice(0, 950), url = /^https?:\/\//.test(e.WebURL ?? "") ? e.WebURL! : TDX, published = time(e.PublishTime);
  return { excerpt, issues: [note, "請對照原公告的起訖點畫線"], closure: {
    id: `${windows[0]?.start.slice(0, 10) ?? base}-tdx-${createHash("sha256").update(`${s.id} ${e.EventID}`).digest("hex").slice(0, 16)}`, title, category: e.EventType === 2 ? "roadwork" : "event", status: "confirmed", basis: "government",
    severity: rules.includes(1) || e.Impact?.Severity === 2 ? "full" : rules.includes(2) || e.Impact?.Severity === 1 ? "partial" : "unknown", bicycleAccess: "unknown", windows, ...(daily ? { daily } : {}),
    segments: [{ name: where[0]?.slice(0, 80) ?? title, geometry: null, ...(shape.length ? { candidates: [{ label: "TDX 提供的範圍", geometry: shape.length === 1 ? { type: "LineString" as const, coordinates: shape[0]! } : { type: "MultiLineString" as const, coordinates: shape }, extent: "approximate" as const }] } : {}), problem: "請依片段的起訖點畫線", extent: "approximate", level: "ground", direction: "unknown" }],
    city: s.city ? [s.city] : cityOf(at!), sources: [{ name: `交通部 TDX${e.Source ? `（${scrub(e.Source).slice(0, 30)}）` : ""}`, url, ...(published ? { publishedAt: isoDate(published) } : {}), fetchedAt, readFrom: ["text"] }],
  } };
}
