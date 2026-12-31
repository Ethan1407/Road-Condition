import Link from "next/link";
import { countyCode } from "../lib/counties.ts";
import { LEVEL_TEXT, levelOf } from "../lib/coverage-levels.ts";
import { CLOSURE_STATUS, isPast, REG, regStatus } from "../lib/events.ts";
import { eventLinks } from "../lib/links.ts";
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
  const { links, missing } = eventLinks(e, now, today);
  return <>
    {links.map((l) => <a key={l.url} className={l.look === "plain" ? "plain-link" : l.look === "second" ? "button second" : "button"} href={l.url} target="_blank" rel="noopener noreferrer">{l.text}</a>)}
    {missing && <span className="muted">還沒找到報名網址</span>}
    {(e.closureStatus === "announced" || e.closureStatus === "estimated") && <Link className="button second" href={`/?date=${e.startDate}&event=${e.id}`}>看封路</Link>}
  </>;
}
/** 還沒公布時，順便說明那個縣市的資料收集到什麼程度 */
export function closureText(e: SportsEvent): string {
  const c = e.venue.city && countyCode(e.venue.city), l = c && levelOf(c);
  return CLOSURE_STATUS[e.closureStatus] + (e.closureStatus === "not_announced" && l && l !== "full" ? `（${e.venue.city}${LEVEL_TEXT[l]}）` : "");
}
