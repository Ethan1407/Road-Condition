// 省道即時封閉換成和其他封路同一種格式，首頁數字、清單、地圖、縣市標籤、路線檢查才會一致。
import { windowsOn } from "./closures.ts";
import { meters, type LngLat } from "./gpx.ts";
import { LIVE, type LiveItem } from "./live-types.ts";
import type { Closure, Segment } from "./schema.ts";
import { addDays, ms, today } from "./time.ts";

const name = (i: LiveItem) => i.title.replace(/\s*道路封閉$/, "");
/** 沒有換算出路段時，線的兩端是同一點：地圖只放路牌，不畫線。連座標都沒有就是空的 */
function shape(i: LiveItem): Segment["geometry"] { return i.lines?.length ? (i.lines.length === 1 ? { type: "LineString", coordinates: i.lines[0]! } : { type: "MultiLineString", coordinates: i.lines }) : { type: "LineString", coordinates: i.point ? [i.point, i.point] : [] }; }
export const asClosures = (items: LiveItem[]): Closure[] => items.flatMap((i): Closure[] => (i.end === null ? [] : [{
  id: i.id, title: i.title, category: "mountain", status: "confirmed", basis: "government", severity: "full", bicycleAccess: "unknown", windows: [{ start: i.start, end: i.end }],
  segments: [{ name: name(i), geometry: shape(i), extent: i.lines?.length ? "exact" : "approximate", level: "ground", direction: "both" }],
  city: i.counties ?? (i.county ? [i.county] : []), sources: [{ name: LIVE.name, url: LIVE.site, publishedAt: i.updatedAt, fetchedAt: i.updatedAt }],
  verification: "live", ...(i.reopen ? { reopenUnsure: true } : {}), ...(i.reason || i.kind ? { notes: [i.kind, i.reason].filter(Boolean).join("：") } : {}),
}]));
export const isLive = (c: Pick<Closure, "verification">): boolean => c.verification === "live";
/** 換算出路段的才能和路線比對 */
export const hasLine = (c: Closure): boolean => !isLive(c) || c.segments.every((s) => s.extent === "exact");

const linesOf = (s: Segment): LngLat[][] => { const g = s.geometry; return (g.type === "LineString" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates) as LngLat[][]; };
const SAME_M = 40, CELL = 0.0005, key = (x: number, y: number) => `${x},${y}`;
/** 沿線每 20 公尺一點 */
function dots(lines: LngLat[][]): LngLat[] { return lines.flatMap((l) => l.flatMap((b, i): LngLat[] => { if (!i) return [b]; const a = l[i - 1]!, n = Math.max(1, Math.ceil(meters(a, b) / 20)); return Array.from({ length: n }, (_, k): LngLat => [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n]); })); }
function nearAny(lines: LngLat[][]): (p: LngLat) => boolean {
  const grid = new Map<string, LngLat[]>(); for (const p of dots(lines)) { const k = key(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL)); grid.set(k, [...(grid.get(k) ?? []), p]); }
  return (p) => { const x = Math.floor(p[0] / CELL), y = Math.floor(p[1] / CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (grid.get(key(x + i, y + j))?.some((q) => meters(p, q) <= SAME_M)) return true; return false; };
}
/** a 有多少比例落在 b 上 */
const share = (a: LngLat[][], b: LngLat[][]): number => { const d = dots(a); if (!d.length) return 0; const on = nearAny(b); return d.filter(on).length / d.length; };
/** 和已審核的封路合在一起。重複時只留一筆：已審核的涵蓋整段就留已審核的；它只有其中一小段、又沒寫自行車規定，就留即時的。其他情況兩筆都留，不能藏掉任何限制 */
export function mergeLive(closures: Closure[], items: LiveItem[], now: number): Closure[] {
  const live = asClosures(items); if (!live.length) return closures; const gone = new Set<string>(), day = today(now);
  for (const l of live) {
    const w = l.windows[0]!, mine = linesOf(l.segments[0]!); if (l.segments[0]!.extent !== "exact") continue;
    const box = mine.flat().reduce((b, p) => [Math.min(b[0]!, p[0]), Math.min(b[1]!, p[1]), Math.max(b[2]!, p[0]), Math.max(b[3]!, p[1])], [180, 90, -180, -90]), inBox = (p: LngLat) => p[0] > box[0]! - 0.001 && p[0] < box[2]! + 0.001 && p[1] > box[1]! - 0.001 && p[1] < box[3]! + 0.001;
    for (const c of closures) {
      if (c.status === "cancelled" || c.conditional || gone.has(c.id)) continue; const near = c.segments.filter((s) => !s.geometry.type.endsWith("Polygon") && linesOf(s).some((x) => x.some(inBox))); if (!near.length) continue;
      const from = Math.max(now, ms(w.start)), times = near.map((s) => [day, addDays(day, 1), addDays(day, 2)].flatMap((d) => windowsOn(c, s, d)));
      const whole = near.filter((s, i) => times[i]!.some((x) => ms(x.start) <= from && ms(x.end) >= ms(w.end)) && (s.severity ?? c.severity) === "full");
      if (whole.length && share(mine, whole.flatMap(linesOf)) >= 0.9) { gone.add(l.id); break; }
      const inside = near.length === c.segments.length && times.every((t) => t.length > 0 && t.every((x) => ms(x.start) >= ms(w.start) && ms(x.end) <= ms(w.end))) && c.segments.every((s) => (s.bicycleAccess ?? c.bicycleAccess) === "unknown") && !c.daily && !c.eventId;
      if (inside && share(c.segments.flatMap(linesOf), mine) >= 0.9) gone.add(c.id);
    }
  }
  return [...closures, ...live].filter((c) => !gone.has(c.id));
}

/** 換算不出路段時，離代表點多近就要提醒 */
export const NOT_SURE_M = 5000;
/** 沒有換算出路段、但可能在這條路線上的即時封閉。寧可多提醒：同一條省道、代表點 5 公里內，或完全沒有位置 */
export function notSure(pieces: LngLat[][], items: LiveItem[]): LiveItem[] {
  return items.filter((i) => {
    if (i.lines?.length) return false; if (!i.point && !i.road) return true;
    if (i.point) { const q = i.point, dy = NOT_SURE_M / 110_000, dx = NOT_SURE_M / 99_000; if (pieces.some((l) => l.some((p) => Math.abs(p[1] - q[1]) < dy && Math.abs(p[0] - q[0]) < dx && meters(p, q) <= NOT_SURE_M))) return true; }
    if (!i.road) return false; const on = nearAny(i.road); return pieces.some((l) => { let n = 0; for (const p of l) if (on(p)) n++; return n >= 15; }); // 取樣點每 10 公尺一個，約 150 公尺
  });
}
