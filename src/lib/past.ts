// 還沒公告的活動，往年封過哪些路。只是參考：不算進檢查結果，也不影響出發時間的排名。
import { countyCode, type CountyCode } from "./counties.ts";
import type { SportsEvent } from "./schema.ts";
/** from、to 是騎車那幾天；只列路線經過的縣市 */
export function pastFor(events: readonly SportsEvent[], from: string, to: string, counties: readonly CountyCode[]): SportsEvent[] {
  return events.filter((e) => { const c = e.venue.city && countyCode(e.venue.city); return e.pastClosures?.length && e.closureStatus === "not_announced" && e.status === "scheduled" && e.startDate <= to && (e.endDate ?? e.startDate) >= from && !!c && counties.includes(c); });
}
