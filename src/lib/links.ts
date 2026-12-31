// 報名和官方網站的按鈕文字。只決定怎麼寫，不去讀對方網站。
import { isPast, regStatus } from "./events.ts";
import type { SportsEvent } from "./schema.ts";
const SITE: Record<string, string> = {
  "bao-ming.com": "伊貝特", "irunner.biji.co": "筆記報名", "running.biji.co": "運動筆記", "biji.co": "運動筆記", "eventgo.tw": "EventGo", "ctrun.com.tw": "全統運動報名網", "lohasnet.tw": "樂活報名網", "focusline.com.tw": "FocusLine",
  "sportaiwan.com": "SporTaiwan", "joinnow.com.tw": "Joinnow", "twrunner.soonnet.org": "台灣跑者", "eventpal.com.tw": "活動咖", "fltmkt.kktix.cc": "KKTIX", "kktix.com": "KKTIX", "accupass.com": "ACCUPASS", "beclass.com": "BeClass", "fun3sport.com": "fun3sport", "docs.google.com": "Google 表單",
};
export const siteName = (url: string): string => { const h = new URL(url).host.replace(/^www\./, ""); return SITE[h] ?? (h.endsWith(".kktix.cc") ? "KKTIX" : h); };
export type EventLink = { url: string; text: string; /** button：主要按鈕；second：次要；plain：一般連結 */ look: "button" | "second" | "plain" };
/** 報名頁和官方網站都要給；找不到報名網址時 missing 是 true */
export function eventLinks(e: SportsEvent, now: number, today: string): { links: EventLink[]; missing: boolean } {
  const links: EventLink[] = [], past = isPast(e, today), off = e.status === "cancelled", reg = e.registration.url, home = e.officialUrl;
  if (reg) { const s = regStatus(e, now), can = !past && !off && (s === "open" || s === "unknown"); links.push({ url: reg, text: can ? `前往${siteName(reg)}報名` : `查看報名頁（${siteName(reg)}）`, look: past || off ? "plain" : can ? "button" : "second" }); }
  if (home && home !== reg) links.push({ url: home, text: "前往官方網站", look: past || off ? "plain" : "second" });
  return { links, missing: !reg && !past && !off };
}
