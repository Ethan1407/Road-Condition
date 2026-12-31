import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsPage, EventsSkeleton } from "../../components/EventsPage.tsx";
import { publishedEvents } from "../../lib/published.ts";
import { pageMeta } from "../../lib/meta.ts";
import { addDays, today } from "../../lib/time.ts";
export const metadata: Metadata = pageMeta("活動行事曆", "全台自行車、路跑、鐵人賽事的日期、報名和封路狀態。", "/events");
/** 即將舉行的活動直接放進頁面，不用再分月下載。從建置當天的上個月算起，之後的篩選由瀏覽器依當天日期做 */
export default function Page() {
  const now = today(), from = addDays(`${now.slice(0, 7)}-01`, -1).slice(0, 7), coming = publishedEvents().filter((e) => (e.endDate ?? e.startDate) >= from), first = coming.filter((e) => (e.endDate ?? e.startDate) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate));
  return <Suspense fallback={<EventsSkeleton first={first} />}><EventsPage coming={coming} first={first.slice(0, 8)} /></Suspense>;
}
