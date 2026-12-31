// 活動還缺哪些資料、多久要重查一次，以及整體完成比例。瀏覽器和伺服器端共用。
import { COUNTY_NAMES } from "./counties.ts";
import type { SportsEvent } from "./schema.ts";
import { addDays } from "./time.ts";

export const FIELDS = { startTime: "起跑時間", distances: "距離", organizer: "主辦單位", registration: "報名網址", venue: "地點" } as const;
export type Field = keyof typeof FIELDS;
/** 自動重查的結果，寫在 data/status/missing.json。found 只是線索，要人看過才會填進活動 */
export type MissingStatus = { at: string; events: { id: string; checkedAt: string; pages: number; error?: string; found?: { field: Field; text: string; url: string }[] }[] };

const NORTH = new Set(["臺北市", "新北市", "桃園市"]);
const lastDay = (e: SportsEvent) => e.endDate ?? e.startDate;
export const isUpcoming = (e: SportsEvent, today: string) => lastDay(e) >= today && e.status !== "cancelled";
export function missingOf(e: SportsEvent): Field[] {
  const has: Record<Field, boolean> = { startTime: !!e.startTime, distances: e.distances.length > 0, organizer: !!e.organizer, registration: !!e.registration.url, venue: !/待公布|未公布|詳見/.test(e.venue.name) };
  return (Object.keys(FIELDS) as Field[]).filter((k) => !has[k]);
}
export const daysTo = (day: string, today: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86400_000);
/** 幾天要重查一次：賽前 14 天起每天，60 天起每週，更早的不查 */
export const checkEvery = (e: SportsEvent, today: string): 1 | 7 | null => { const n = daysTo(e.startDate, today); return !isUpcoming(e, today) || n > 60 ? null : n <= 14 ? 1 : 7; };
/** 這次輪到要重查的活動。checked 是上次查的日期 */
export function isDue(e: SportsEvent, today: string, checked: string | undefined): boolean {
  const every = checkEvery(e, today); return every !== null && missingOf(e).length > 0 && (!checked || checked.slice(0, 10) <= addDays(today, -every));
}
export type Gap = { event: SportsEvent; fields: Field[]; days: number };
/** 雙北桃園先，再看賽期 */
export const missingList = (events: readonly SportsEvent[], today: string): Gap[] => events.filter((e) => isUpcoming(e, today)).map((event) => ({ event, fields: missingOf(event), days: Math.max(0, daysTo(event.startDate, today)) })).filter((g) => g.fields.length > 0)
  .sort((a, b) => Number(!NORTH.has(a.event.venue.city ?? "")) - Number(!NORTH.has(b.event.venue.city ?? "")) || a.event.startDate.localeCompare(b.event.startDate));

export type Completeness = { total: number; fields: Record<Field, number>; closures: Record<"known" | "past" | "none" | "unknown", number>; counties: { name: string; total: number; known: number; unknown: number }[]; overdue: SportsEvent[] };
export function completeness(events: readonly SportsEvent[], today: string, status: MissingStatus | null = null): Completeness {
  const next = events.filter((e) => isUpcoming(e, today)), known = (e: SportsEvent) => e.closureStatus === "announced" || e.closureStatus === "estimated", count = (f: (e: SportsEvent) => boolean) => next.filter(f).length;
  const checked = new Map(status?.events.map((x) => [x.id, x.checkedAt]));
  return {
    total: next.length, fields: Object.fromEntries((Object.keys(FIELDS) as Field[]).map((k) => [k, count((e) => !missingOf(e).includes(k))])) as Record<Field, number>,
    closures: { known: count(known), none: count((e) => e.closureStatus === "none"), past: count((e) => e.closureStatus === "not_announced" && !!e.pastClosures), unknown: count((e) => e.closureStatus === "not_announced" && !e.pastClosures) },
    counties: COUNTY_NAMES.map((name) => { const mine = next.filter((e) => e.venue.city === name); return { name, total: mine.length, known: mine.filter(known).length, unknown: mine.filter((e) => e.closureStatus === "not_announced").length }; }),
    overdue: next.filter((e) => isDue(e, today, checked.get(e.id))),
  };
}
