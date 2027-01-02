// 每週的連結檢查，以及太久沒有重新確認的封路。結果只給審核的人看，不會自動改資料。
import { allTimes, unfinished } from "./closures.ts";
import type { Closure, SportsEvent } from "./schema.ts";
import { dayRange, isoDate, ms } from "./time.ts";

/** gone：網頁不見了；later：這次讀不到，可能只是暫時的或從國外連不上 */
export type LinkState = "gone" | "later";
export type BadLink = { url: string; state: LinkState; reason: string; since: string; items: { id: string; title: string }[] };
export type LinkStatus = { at: string; checked: number; links: BadLink[] };
export type Target = { url: string; items: { id: string; title: string }[] };

/** 沒有公布結束日的管制，這麼多天沒有重新確認就要提醒 */
export const STALE_DAYS = 90;
export const isStale = (c: Closure, now: number): boolean => c.verification === "verified" && !!c.verifiedAt && c.status !== "cancelled" && allTimes(c).rules.some((r) => !r.until) && now - ms(c.verifiedAt) > STALE_DAYS * 86400_000;
export const staleClosures = (list: readonly Closure[], now: number): Closure[] => list.filter((c) => isStale(c, now)).sort((a, b) => a.verifiedAt!.localeCompare(b.verifiedAt!));

/** 還沒結束的封路和活動用到的網址，每個網址一筆 */
export function linkTargets(closures: readonly Closure[], events: readonly SportsEvent[], now: number): Target[] {
  const out = new Map<string, Target>(), today = isoDate(new Date(now).toISOString());
  const add = (url: string | undefined, id: string, title: string) => { if (!url) return; const t = out.get(url) ?? { url, items: [] }; if (!t.items.some((x) => x.id === id)) t.items.push({ id, title }); out.set(url, t); };
  for (const c of unfinished([...closures], now)) for (const s of c.sources) add(s.url, c.id, c.title);
  for (const e of events) if (e.status !== "cancelled" && dayRange(e.endDate ?? e.startDate)[1] > now && (e.endDate ?? e.startDate) >= today) for (const u of [e.officialUrl, e.registration.url, ...e.sources.map((s) => s.url)]) add(u, e.id, e.name);
  return [...out.values()];
}
/** 有些網站不見了還是回 200，從標題看 */
export const looksGone = (html: string): boolean => { const title = /<title[^>]*>([^<]*)/i.exec(html)?.[1] ?? ""; return /^\s*404\b|404 (?:not found|error|錯誤)|找不到(網頁|頁面|資料|檔案)|頁面不存在|查無此|not found/i.test(title); };
export const stateOf = (reason: string): LinkState => (/網站回應 (404|410)|網頁寫找不到/.test(reason) ? "gone" : "later");
/** 同一個網址持續壞掉時，保留第一次發現的時間 */
export function mergeLinks(before: LinkStatus | null, at: string, checked: number, bad: { target: Target; reason: string }[]): LinkStatus {
  const old = new Map(before?.links.map((l) => [l.url, l]));
  const links = bad.map(({ target, reason }): BadLink => { const state = stateOf(reason), was = old.get(target.url); return { url: target.url, state, reason, since: was?.state === state ? was.since : at, items: target.items }; });
  return { at, checked, links: links.sort((a, b) => Number(a.state !== "gone") - Number(b.state !== "gone") || a.url.localeCompare(b.url)) };
}
