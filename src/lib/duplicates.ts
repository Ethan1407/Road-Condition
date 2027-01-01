// 找出可能重複的封路。只提醒，不會自動合併；確認過不是重複的寫在 notDuplicates。
import type { Position } from "geojson";
import { allTimes } from "./closures.ts";
import type { Closure } from "./schema.ts";
import { ms } from "./time.ts";

export type Duplicate = { a: { id: string; title: string }; b: { id: string; title: string }; reason: string };
const KX = 101_500, KY = 110_770, NEAR = 60, FOREVER = 8.64e15;
const pairs = (s: string) => { const t = s.normalize("NFKC").replaceAll("臺", "台").replace(/\d+年?|[^\p{L}]|活動|工程|施工|管制|封閉|交通/gu, ""); return new Set([...t].slice(1).map((c, i) => t[i] + c)); };
/** 名稱有一半以上的字相同 */
export function similarName(a: string, b: string): boolean { const x = pairs(a), y = pairs(b), n = Math.min(x.size, y.size); return n > 0 && [...x].filter((p) => y.has(p)).length >= 0.5 * n; }
const spans = (c: Closure): [number, number][] => { const t = allTimes(c); return [...t.windows.map((w): [number, number] => [ms(w.start), ms(w.end)]), ...t.rules.map((r): [number, number] => [ms(`${r.from}T00:00:00+08:00`), r.until ? ms(`${r.until}T24:00:00+08:00`) : FOREVER])]; };
const paths = (c: Closure): Position[][] => c.segments.flatMap(({ geometry: g }) => (g.type === "LineString" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates));
function away(p: Position, line: Position[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) { const ax = (line[i - 1]![0]! - p[0]!) * KX, ay = (line[i - 1]![1]! - p[1]!) * KY, dx = (line[i]![0]! - line[i - 1]![0]!) * KX, dy = (line[i]![1]! - line[i - 1]![1]!) * KY, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy)); }
  return best;
}
/** 較短的那筆有一半以上的點在另一筆旁邊 */
function sameRoute(a: Closure, b: Closure): boolean {
  const pa = paths(a), pb = paths(b), share = (x: Position[][], y: Position[][]) => { const all = x.flat(); return all.filter((p) => y.some((l) => away(p, l) < NEAR)).length / Math.max(all.length, 1); };
  return Math.max(share(pa, pb), share(pb, pa)) >= 0.5;
}
export function findDuplicates(closures: readonly Closure[]): Duplicate[] {
  const gone = new Set(closures.flatMap((c) => c.supersedes ?? [])), list = closures.filter((c) => c.status !== "cancelled" && !gone.has(c.id)), out: Duplicate[] = [], times = new Map(list.map((c) => [c.id, spans(c)]));
  for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) {
    if (a.notDuplicates?.includes(b.id) || b.notDuplicates?.includes(a.id)) continue;
    const same = !!a.eventId && a.eventId === b.eventId;
    if (!same && !(a.city.some((c) => b.city.includes(c)) && similarName(a.title, b.title) && times.get(a.id)!.some((x) => times.get(b.id)!.some((y) => x[0] < y[1] && y[0] < x[1])) && sameRoute(a, b))) continue;
    out.push({ a: { id: a.id, title: a.title }, b: { id: b.id, title: b.title }, reason: same ? "同一場活動" : "同縣市、時間重疊、路線和名稱都相近" });
  }
  return out;
}
