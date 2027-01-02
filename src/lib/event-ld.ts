import { SITE_URL } from "./config.ts";
import type { SportsEvent } from "./schema.ts";
/** 給搜尋引擎看的活動資料。只填真的有的欄位 */
export function eventLd(e: SportsEvent): Record<string, unknown> {
  const old = e.previousDates?.at(-1)?.startDate, state = e.status === "cancelled" ? "EventCancelled" : e.status === "postponed" ? "EventPostponed" : old ? "EventRescheduled" : "EventScheduled";
  return {
    "@context": "https://schema.org", "@type": "Event", name: e.name, url: `${SITE_URL}/events/${e.id}`,
    startDate: e.startTime ? `${e.startDate}T${e.startTime}:00+08:00` : e.startDate, ...(e.endDate ? { endDate: e.endDate } : {}),
    eventStatus: `https://schema.org/${state}`, ...(old ? { previousStartDate: old } : {}),
    ...(e.venue.name || e.venue.city ? { location: { "@type": "Place", name: e.venue.name || e.venue.city, address: { "@type": "PostalAddress", ...(e.venue.city ? { addressRegion: e.venue.city } : {}), addressCountry: "TW" } } } : {}),
    ...(e.organizer ? { organizer: { "@type": "Organization", name: e.organizer } } : {}),
    ...(e.officialUrl ? { sameAs: e.officialUrl } : {}),
  };
}
/** 放進網頁前把 < 換掉，外部文字就不能結束 script 標籤 */
export const ldText = (v: unknown): string => JSON.stringify(v).replaceAll("<", "\\u003c");
