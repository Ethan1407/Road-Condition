import type { SportsEvent } from "./schema.ts";
import { COVERED_CITY_NAMES } from "./config.ts";
import { ms } from "./time.ts";

export const SPORT = { cycling: "自行車", running: "路跑", triathlon: "鐵人", other: "其他" } as const;
export const REG = { upcoming: "尚未開始", open: "報名中", closed: "報名截止", sold_out: "已額滿", unknown: "尚未公布" } as const;
export type RegStatus = keyof typeof REG;

/** 報名狀態每次依現在時間計算，不寫死在資料裡 */
export function regStatus(e: SportsEvent, now = Date.now()): RegStatus {
  const { opensAt, closesAt, soldOut, closed } = e.registration;
  if (closed) return "closed";
  if (closesAt && now > ms(closesAt)) return "closed";
  if (now >= ms(`${e.startDate}T23:59:59+08:00`)) return "closed";
  if (soldOut) return "sold_out";
  if (opensAt && now < ms(opensAt)) return "upcoming";
  return opensAt || closesAt ? "open" : "unknown";
}
export const isPast = (e: SportsEvent, today: string) => (e.endDate ?? e.startDate) < today;
export const isCovered = (e: SportsEvent) => !!e.venue.city && COVERED_CITY_NAMES.includes(e.venue.city);
export const CLOSURE_STATUS = { announced: "已公告", estimated: "依路線或主辦單位資料推測", not_announced: "尚未公布", none: "確認沒有封路" } as const;

export type EventFilter = { tab: "upcoming" | "past"; from?: string; to?: string; sport?: string; city?: string; reg?: string; q?: string };
export function filterEvents(events: SportsEvent[], f: EventFilter, today: string, now = Date.now()): SportsEvent[] {
  const q = f.q?.trim().toLowerCase().replaceAll("台", "臺");
  const list = events.filter((e) =>
    isPast(e, today) === (f.tab === "past") &&
    (!f.from || (e.endDate ?? e.startDate) >= f.from) && (!f.to || e.startDate <= f.to) &&
    (!f.sport || e.sport === f.sport) && (!f.city || e.venue.city === f.city) &&
    (!f.reg || regStatus(e, now) === f.reg) && (!q || e.name.toLowerCase().replaceAll("台", "臺").includes(q)));
  const dir = f.tab === "past" ? -1 : 1;
  return list.sort((a, b) => dir * (a.startDate.localeCompare(b.startDate)) || a.name.localeCompare(b.name, "zh-Hant"));
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** RFC 5545：每行最多 75 bytes，不能切斷多位元組字元 */
function fold(line: string): string {
  const out: string[] = []; let cur = "", size = 0;
  for (const ch of line) { const n = new TextEncoder().encode(ch).length; if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; size = 0; } cur += ch; size += n; }
  return [...out, cur].join("\r\n ");
}
export function toIcs(e: SportsEvent, stamp: string): string {
  const d = (s: string) => s.replaceAll("-", ""), next = new Date(Date.parse((e.endDate ?? e.startDate) + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d+/g, "");
  const link = e.officialUrl ?? e.registration.url ?? e.sources[0]!.url;
  // 不知道結束時間，所以有起跑時間時只寫開始，沒有時當成全天活動
  const when = e.startTime ? [`DTSTART:${utc(`${e.startDate}T${e.startTime}:00+08:00`)}`] : [`DTSTART;VALUE=DATE:${d(e.startDate)}`, `DTEND;VALUE=DATE:${d(next)}`];
  const status = e.status === "cancelled" ? "CANCELLED" : e.status === "postponed" ? "TENTATIVE" : "CONFIRMED";
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//road-closure-map//zh-TW", "BEGIN:VEVENT", `UID:${e.id}@road-closure-map`, `DTSTAMP:${utc(stamp)}`, ...when,
    `SUMMARY:${esc(e.name)}`, `LOCATION:${esc([e.venue.city, e.venue.name].filter(Boolean).join(" "))}`, `URL:${link}`, `STATUS:${status}`, "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}
