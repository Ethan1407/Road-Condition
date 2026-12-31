// 短路段在縮小的地圖上只有幾個像素，所以改畫固定長度、順著道路方向的短線標記；放大到真實長度比標記長時換回真實路線。
// 標記和路線在同一個圖資來源、用整數縮放層級切換，所以兩者不會同時出現。純計算，可以單獨測試。
import type { Feature, Position } from "geojson";
import type { ActiveClosure, ActiveSegment, Style } from "./closures.ts";

/** 標記的長度（像素） */
export const MARK_PX = 26;
export const MARK_ZOOMS = { min: 4, max: 17 } as const;
const EARTH = 40_075_016.686, TILE = 512;
/** 這個縮放層級時，一個像素是幾公尺 */
export const metersPerPx = (lat: number, zoom: number) => (EARTH * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom);
export type Bounds = [west: number, south: number, east: number, north: number];

export function boundsOf(items: ActiveClosure[]): Bounds | null { return merge(items.flatMap((i) => i.segments.map((s) => boundsOfSegment(s)))); }
function merge(list: Bounds[]): Bounds | null { return list.length ? list.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) : null; }
const linesOf = (s: ActiveSegment): Position[][] => { const g = s.segment.geometry; return g.type === "LineString" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates; };
function boundsOfSegment(s: ActiveSegment): Bounds {
  const b: Bounds = [180, 90, -180, -90];
  for (const l of linesOf(s)) for (const p of l) { b[0] = Math.min(b[0], p[0]!); b[1] = Math.min(b[1], p[1]!); b[2] = Math.max(b[2], p[0]!); b[3] = Math.max(b[3], p[1]!); }
  return b;
}
const sizeM = (b: Bounds) => Math.hypot((b[2] - b[0]) * 111_320 * Math.cos((b[1] * Math.PI) / 180), (b[3] - b[1]) * 110_770);
const JOIN_M = 80;
/** 每個路段從哪個縮放層級開始畫真實路線；0 代表一直都畫。
 *  同一筆裡頭尾相接、樣式相同的路段當成一整條：整條夠長就畫線，不在線上又疊好幾個標記 */
export function realFrom(item: ActiveClosure): number[] {
  const segs = item.segments, ends = segs.map((s) => linesOf(s).flatMap((l) => [l[0]!, l.at(-1)!])), box = segs.map(boundsOfSegment), group = segs.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : root(group[i]!)), near = (p: Position, q: Position) => Math.abs(p[1]! - q[1]!) < 0.001 && Math.hypot((p[0]! - q[0]!) * 101_000, (p[1]! - q[1]!) * 110_770) < JOIN_M;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    if (segs[i]!.style !== segs[j]!.style || root(i) === root(j)) continue; const a = box[i]!, b = box[j]!; if (a[0] > b[2] + 0.001 || b[0] > a[2] + 0.001 || a[1] > b[3] + 0.001 || b[1] > a[3] + 0.001) continue;
    if (ends[i]!.some((p) => linesOf(segs[j]!).some((l) => l.some((q) => near(p, q)))) || ends[j]!.some((p) => linesOf(segs[i]!).some((l) => l.some((q) => near(p, q))))) group[root(j)] = root(i);
  }
  return segs.map((_, i) => fromOf(merge(box.filter((_b, j) => root(j) === root(i)))!));
}
function fromOf(b: Bounds): number {
  const m = Math.max(sizeM(b), 1), z = Math.ceil(Math.log2((MARK_PX * EARTH * Math.cos((b[1] * Math.PI) / 180)) / (TILE * m)));
  return z <= MARK_ZOOMS.min ? 0 : Math.min(z, MARK_ZOOMS.max + 1);
}
/** 最長那條線的中點，和那裡的道路方向（相對正東方順時針幾度，-90 到 90） */
export function middle(s: ActiveSegment): { at: [number, number]; angle: number } {
  const len = (l: Position[]) => l.slice(1).reduce((n, p, i) => n + Math.hypot(p[0]! - l[i]![0]!, p[1]! - l[i]![1]!), 0), line = linesOf(s).reduce((a, b) => (len(b) > len(a) ? b : a)), total = len(line);
  const point = (d: number): Position => { let run = 0; for (let i = 1; i < line.length; i++) { const a = line[i - 1]!, b = line[i]!, n = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); if (run + n >= d && n) { const f = (d - run) / n; return [a[0]! + (b[0]! - a[0]!) * f, a[1]! + (b[1]! - a[1]!) * f]; } run += n; } return line.at(-1)!; };
  const m = point(total / 2), a = point(total * 0.3), b = point(total * 0.7), east = (b[0]! - a[0]!) * Math.cos((m[1]! * Math.PI) / 180), north = b[1]! - a[1]!;
  if (s.segment.geometry.type.endsWith("Polygon")) { const c = boundsOfSegment(s); return { at: [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], angle: 0 }; }
  let angle = (-Math.atan2(north, east) * 180) / Math.PI; if (angle > 90) angle -= 180; if (angle <= -90) angle += 180;
  return { at: [m[0]!, m[1]!], angle: Math.round(angle) };
}

const RANK: Record<Style, number> = { full: 0, partial: 1, estimated: 2, live: 3 };
export type MarkProps = { mark: true; z: number; ids: string; n: number; icon: string; angle: number; rank: number; selected: boolean };
type Piece = { id: string; from: number; at: [number, number]; angle: number; style: Style; unverified: boolean };
/** 每個縮放層級各算一次。同一處有好幾筆時只畫最嚴重的一個標記，點下去再列出全部 */
export function marks(items: ActiveClosure[], selected: string | null): Feature[] {
  const real = new Map(items.map((i) => [i, realFrom(i)])), pieces: Piece[] = items.flatMap((i) => i.segments.flatMap((s, k) => { const from = real.get(i)![k]!; return from ? [{ id: i.closure.id, from, ...middle(s), style: s.style, unverified: i.closure.verification === "unverified" }] : []; }));
  const out: Feature[] = [], best = (p: Piece) => (p.id === selected ? -10 : 0) + RANK[p.style] + (p.unverified ? 0.5 : 0);
  pieces.sort((a, b) => best(a) - best(b));
  for (let z = MARK_ZOOMS.min; z <= MARK_ZOOMS.max; z++) {
    const groups: { x: number; y: number; first: Piece; ids: Set<string> }[] = [], world = TILE * 2 ** z;
    for (const p of pieces) {
      if (p.from <= z) continue;
      const x = ((p.at[0] + 180) / 360) * world, r = (p.at[1] * Math.PI) / 180, y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * world;
      const g = groups.find((k) => Math.hypot(k.x - x, k.y - y) < MARK_PX); if (g) g.ids.add(p.id); else groups.push({ x, y, first: p, ids: new Set([p.id]) });
    }
    for (const { first: p, ids } of groups) { const on = !!selected && ids.has(selected); out.push({ type: "Feature", geometry: { type: "Point", coordinates: p.at }, properties: { mark: true, z, ids: [...ids].join(), n: ids.size, icon: `mark-${p.unverified ? "unverified" : p.style}${on ? "-on" : ""}`, angle: p.angle, rank: on ? 9 : 5 - RANK[p.style], selected: on } satisfies MarkProps }); }
  }
  return out;
}
