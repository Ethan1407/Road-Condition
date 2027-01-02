// 即時封閉的格式與判斷，瀏覽器和伺服器共用。
import type { CountyCode } from "./counties.ts";
import type { LngLat } from "./gpx.ts";
import { dayRange, ms } from "./time.ts";

export type LiveItem = { id: string; title: string; area: string; reason: string; /** 例如「預警性封閉」 */ kind: string; start: string; /** 警廣沒有預計結束時間 */ end: string | null; updatedAt: string; /** 公告給的代表點，不是整段範圍 */ point: [number, number] | null; /** 來源沒寫縣市、也沒有座標時是 null */ county: CountyCode | null; /** 省道公里數換算出的路段 */ lines?: LngLat[][]; /** 換算不出時附上整條省道，只用來判斷路線有沒有經過同一條路 */ road?: LngLat[][]; /** 路段經過的縣市 */ counties?: CountyCode[]; /** 公告寫明預定時間之後還要看路況決定 */ reopen?: boolean };
/** roads：省道封閉示警；radio：警廣通報的坍方和道路中斷 */
export type LiveAll = { roads: Live; radio: Live };
export type Live = { state: "ok"; /** 來源最新一則的時間，沒有新通報時不會動 */ dataAt: string; /** 我們成功抓取的時間。省道一定有；警廣只有轉送來的才有 */ fetchedAt?: string; /** 不是當場向來源抓的：由台灣的電腦轉送，或改用 TDX */ via?: "relay" | "tdx"; items: LiveItem[] } | { state: "unavailable" };
export const LIVE = { feed: "https://alerts.ncdr.nat.gov.tw/JSONAtomFeed.ashx", site: "https://alerts.ncdr.nat.gov.tw/", name: "交通部公路局（災防中心民生示警平台）", keepMs: 5 * 60_000, /** 抓取後多久就不能當成現況 */ staleMs: 60 * 60_000, /** 平台收全台各種示警，整天沒有任何一則才是來源異常 */ quietMs: 24 * 3600_000, retryMs: 60_000, gapMs: 3000, details: 2 } as const;
/** 警廣沒有提供產生時間，用最新一則通報判斷；半夜常有 4 小時沒有新通報，所以放寬到 6 小時 */
export const RADIO = { feed: "https://rtr.pbs.gov.tw/NMP103_PbsWS/resources/roadData/opendata", site: "https://data.gov.tw/dataset/15221", name: "警察廣播電臺即時路況", staleMs: 6 * 3600_000 } as const;
/** 轉送的資料：抓取後 45 分鐘內算新，超過 3 小時就不顯示；至少隔 20 分鐘才再送一次 */
export const FEED = { freshMs: 45 * 60_000, deadMs: 3 * 3600_000, gapMs: 20 * 60_000 } as const;
export const isAging = (l: Live, now: number): boolean => l.state === "ok" && !!l.via && !!l.fetchedAt && now - ms(l.fetchedAt) > FEED.freshMs;
/** 瀏覽器端再檢查一次：網頁開著很久時，舊資料不能當成現況。省道只看抓取時間 */
export const freshLive = (l: Live, now: number): Live => (l.state === "ok" && now - ms(l.fetchedAt ?? l.dataAt) > LIVE.staleMs ? { state: "unavailable" } : l);
/** 警廣另外看最新一則通報的時間 */
export const freshRadio = (l: Live, now: number): Live => (l.state === "ok" && (now - ms(l.dataAt) > RADIO.staleMs + LIVE.keepMs || (!!l.fetchedAt && now - ms(l.fetchedAt) > FEED.deadMs)) ? { state: "unavailable" } : l);
/** 今天（或今天某一刻）有效的封閉 */
export function liveOn(l: LiveItem[], day: string, t: number | null, now: number): LiveItem[] { const [s, e] = dayRange(day); return l.filter((i) => { const end = i.end === null ? Infinity : ms(i.end); return end > now && (t === null ? ms(i.start) < e && end > s : ms(i.start) <= t && end > t); }); }
