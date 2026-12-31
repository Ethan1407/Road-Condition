import Link from "next/link";
import { CLOSURE_STATUS, isCovered, isPast, REG, regStatus } from "../lib/events.ts";
import type { SportsEvent } from "../lib/schema.ts";
import { longDate } from "../lib/time.ts";

export const NONE = "未提供";
export const eventDates = (e: SportsEvent) => longDate(e.startDate) + (e.endDate && e.endDate !== e.startDate ? ` 至 ${longDate(e.endDate)}` : "");

export function Notice({ event: e }: { event: SportsEvent }) {
  const old = e.previousDates?.at(-1);
  if (e.status === "cancelled") return <p className="notice cancelled"><b>已取消</b></p>;
  if (e.status === "postponed" || old) return <p className="notice"><b>{e.status === "postponed" ? "延期" : "已改期"}</b>{old && `　原訂 ${longDate(old.startDate)}`}</p>;
  if (e.otherDate) return <p className="notice"><b>日期待確認</b>　另有來源寫 {longDate(e.otherDate)}，請向主辦單位確認</p>;
  return null;
}
export function RegText({ event: e, now, today }: { event: SportsEvent; now: number; today: string }) {
  const s = regStatus(e, now);
  // 取消，或延期但還沒有新日期：原訂那天沒有舉行
  const held = e.status !== "cancelled" && !(e.status === "postponed" && !e.previousDates?.length);
  return isPast(e, today) ? <>{held ? "活動已結束" : "原訂日期沒有舉行"}</> : <>{s === "closed" ? "" : "報名："}{REG[s]}</>;
}
export function Actions({ event: e, now, today }: { event: SportsEvent; now: number; today: string }) {
  const past = isPast(e, today), reg = regStatus(e, now), on = e.status !== "cancelled";
  return <>
    {!past && on && e.registration.url && (reg === "open" || reg === "unknown") && <a className="button" href={e.registration.url} target="_blank" rel="noopener noreferrer">{reg === "open" ? "報名" : "報名網頁"}</a>}
    {(e.closureStatus === "announced" || e.closureStatus === "estimated") && <Link className="button second" href={`/?date=${e.startDate}&event=${e.id}`}>看封路</Link>}
  </>;
}
export const closureText = (e: SportsEvent) => (isCovered(e) ? CLOSURE_STATUS[e.closureStatus] : "目前封路資料只涵蓋雙北桃園");
