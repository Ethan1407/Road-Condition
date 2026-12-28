// 把不同網站的同一場賽事合併成一筆。
import type { EventDraft } from "../../src/lib/event-draft.ts";
import type { SportsEvent } from "../../src/lib/schema.ts";
import { createHash } from "node:crypto";
import { sportOf, type Raw } from "./events.ts";

const tidy = (s: string) => s.normalize("NFKC").toLowerCase().replaceAll("台", "臺").replace(/20\d\d ?年?|1[12]\d ?年度?|第 ?[\d一二三四五六七八九十]+ ?屆/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const core = (s: string) => tidy(s).replace(/半程馬拉松|超級馬拉松|馬拉松|路跑賽?|公益|全國|國際|活動|自行車|挑戰賽?|marathon|run/g, "");
const grams = (s: string) => new Set([...s].slice(1).map((c, i) => s[i] + c));
export function likeness(a: string, b: string): number {
  const one = (x: string, y: string) => { const p = grams(x), q = grams(y); return p.size && q.size ? [...p].filter((g) => q.has(g)).length / Math.min(p.size, q.size) : x && x === y ? 1 : 0; };
  const x = core(a), y = core(b); return x.length > 1 && y.length > 1 ? one(x, y) : one(tidy(a), tidy(b));
}
/** 整個名稱幾乎一樣，用來判斷「同一場但日期不同」 */
const twin = (a: string, b: string) => { const p = grams(tidy(a)), q = grams(tidy(b)); return [...p].filter((g) => q.has(g)).length / Math.max(p.size, q.size, 1) >= 0.7; };
const urlKey = (u?: string) => { if (!u) return ""; const x = new URL(u); return x.host.replace(/^www\./, "") + x.pathname.replace(/\/(index\.\w+)?$/, "") + x.search; };
const last = (e: { startDate: string; endDate?: string }) => e.endDate ?? e.startDate, days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
type Dated = { name: string; startDate: string; endDate?: string; city?: string; url?: string };
const cityOk = (a: Dated, b: Dated) => !a.city || !b.city || a.city === b.city;
export function same(a: Dated, b: Dated): boolean {
  if (a.startDate > last(b) || b.startDate > last(a) || !cityOk(a, b)) return false;
  return likeness(a.name, b.name) >= 0.6 || (!!a.url && urlKey(a.url) === urlKey(b.url));
}
const REG = /bao-ming\.com|biji\.co|lohasnet|joinnow|ctrun|focusline|kktix|beclass|sportaiwan|eventpal|soonnet|accupass/;
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

export type Merged = { draft: EventDraft; raws: Raw[] };
export function merge(raws: Raw[], trust: Record<string, number>, fetchedAt: string): Merged[] {
  const groups: Raw[][] = [];
  for (const r of [...raws].sort((a, b) => (trust[b.source] ?? 0) - (trust[a.source] ?? 0))) {
    // 同一個網站的兩筆通常真的是兩場；只有同連結又連續兩天，或同一天名稱幾乎一樣，才當成同一場
    const g = groups.find((x) => x.some((y) => y.source === r.source)
      ? x.some((y) => y.source === r.source && cityOk(y, r) && ((!!y.url && y.url === r.url && likeness(y.name, r.name) === 1 && days(y.startDate, r.startDate) <= 1) || (y.startDate === r.startDate && last(y) === last(r) && twin(y.name, r.name))))
      : x.some((y) => same(y, r)));
    if (g) g.push(r); else groups.push([r]);
  }
  return groups.map((g): Merged => {
    const best = g[0]!, first = <T>(f: (r: Raw) => T | undefined) => g.map(f).find((v) => v !== undefined && v !== ""), issues: string[] = [];
    const own = g.filter((r) => r.source === best.source), startDate = own.map((r) => r.startDate).sort()[0]!, end = own.map(last).sort().at(-1)!;
    // 名稱幾乎相同但日期對不上：可能改期，也可能有一邊寫錯
    for (const o of groups) if (o !== g) for (const r of o) if (!g.some((x) => x.source === r.source) && cityOk(best, r) && (startDate > last(r) || r.startDate > end) && days(startDate, r.startDate) <= 45 && twin(best.name, r.name)) issues.push(`${r.source}的日期是 ${r.startDate}，和這裡不同，請確認`);
    const reg = first((r) => (r.url && REG.test(r.url) ? r.url : undefined)), official = first((r) => (r.url && !REG.test(r.url) ? r.url : undefined)), withCity = first((r) => (r.place && r.city && r.place.replaceAll("台", "臺").startsWith(r.city) ? r.place : undefined)), city = first((r) => r.city);
    const place = (withCity ?? first((r) => r.place) ?? "").replaceAll("台", "臺");
    const event = clean({
      id: `${startDate}-${createHash("sha256").update(tidy(best.name)).digest("hex").slice(0, 6)}`, name: best.name, sport: first((r) => r.sport) ?? sportOf(best.name), startDate, endDate: end > startDate ? end : undefined, startTime: first((r) => r.startTime),
      venue: clean({ name: (city && place.startsWith(city) && place[city.length] !== "立" ? place.slice(city.length) : place) || "地點待公布", city: city as SportsEvent["venue"]["city"] }), distances: first((r) => (r.distances.length ? r.distances : undefined)) ?? [], organizer: first((r) => r.organizer),
      registration: clean({ url: reg, opensAt: first((r) => r.opensAt), closesAt: first((r) => r.closesAt), closed: first((r) => r.closed) }), officialUrl: official, status: "scheduled" as const, closureStatus: "not_announced" as const,
      sources: [...new Map(g.map((r) => [r.source, { name: r.source, url: r.page, fetchedAt }])).values()],
    });
    return { draft: { issues: [...new Set(issues)], event }, raws: g };
  });
}
