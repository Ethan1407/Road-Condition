// 即時封閉的格式與判斷，瀏覽器和伺服器共用。
import { dayRange, ms } from "./time.ts";

export type LiveItem = { id: string; title: string; area: string; reason: string; /** 例如「預警性封閉」 */ kind: string; start: string; end: string; updatedAt: string; /** 公告給的代表點，不是整段範圍 */ point: [number, number] | null };
export type Live = { state: "ok"; /** 來源產生資料的時間 */ dataAt: string; items: LiveItem[] } | { state: "unavailable" };
export const LIVE = { feed: "https://alerts.ncdr.nat.gov.tw/JSONAtomFeed.ashx", site: "https://alerts.ncdr.nat.gov.tw/", name: "交通部公路局（災防中心民生示警平台）", keepMs: 5 * 60_000, staleMs: 60 * 60_000, retryMs: 60_000, gapMs: 3000, details: 2 } as const;
/** 瀏覽器端再檢查一次：網頁開著很久時，舊資料不能當成現況 */
export const freshLive = (l: Live, now: number): Live => (l.state === "ok" && now - ms(l.dataAt) > LIVE.staleMs + LIVE.keepMs ? { state: "unavailable" } : l);
/** 今天（或今天某一刻）有效的封閉 */
export function liveOn(l: LiveItem[], day: string, t: number | null, now: number): LiveItem[] { const [s, e] = dayRange(day); return l.filter((i) => ms(i.end) > now && (t === null ? ms(i.start) < e && ms(i.end) > s : ms(i.start) <= t && ms(i.end) > t)); }
