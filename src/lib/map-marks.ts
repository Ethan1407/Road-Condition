// 地圖上的路牌和線要放在哪裡。純計算，可以單獨測試。
// 每個縮放層級各算一次，用整數縮放層級切換。路牌永遠直立；線太短就不畫，只留路牌，不會畫出假的長度。
import type { Feature, Position } from "geojson";
import type { ActiveClosure, ActiveSegment } from "./closures.ts";
import { certaintyOf, rideOf, rideOfSegment, RIDES, type Ride } from "./ride.ts";

/** 縮放層級：city 以下看縣市標籤，street 以上看街道 */
export const LEVELS = { city: 8, street: 13 } as const;
export const SIGN_ZOOMS = { min: 4, max: 18 } as const;
/** 真實長度在畫面上超過這個像素才畫線；看街道時放寬，因為已經看得出真實長度 */
export const LINE_PX = { city: 24, street: 8 } as const;
/** 路牌相對於原始大小（30 × 34）的比例 */
export const SIGN_SCALE = { city: 0.75, street: 0.87, picked: 1.2 } as const;
/** 同一筆的路段在畫面上比這個近，就共用一個路牌 */
const SPREAD = 90;
const EARTH = 40_075_016.686, TILE = 512;
/** 這個縮放層級時，一個像素是幾公尺 */
export const metersPerPx = (lat: number, zoom: number) => (EARTH * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom);
/** 經緯度換成這個縮放層級的像素座標 */
export const pixel = (p: readonly number[], zoom: number): [number, number] => { const world = TILE * 2 ** zoom, r = (p[1]! * Math.PI) / 180; return [((p[0]! + 180) / 360) * world, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * world]; };
export type Bounds = [west: number, south: number, east: number, north: number];

export function boundsOf(items: ActiveClosure[]): Bounds | null { return merge(items.filter(placed).flatMap((i) => i.segments.map((s) => boundsOfSegment(s)))); }
function merge(list: Bounds[]): Bounds | null { return list.length ? list.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) : null; }
const linesOf = (s: ActiveSegment): Position[][] => { const g = s.segment.geometry; return g.type === "LineString" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates; };
function boundsOfSegment(s: ActiveSegment): Bounds {
  const b: Bounds = [180, 90, -180, -90];
  for (const l of linesOf(s)) for (const p of l) { b[0] = Math.min(b[0], p[0]!); b[1] = Math.min(b[1], p[1]!); b[2] = Math.max(b[2], p[0]!); b[3] = Math.max(b[3], p[1]!); }
  return b;
}
const sizeM = (b: Bounds) => Math.hypot((b[2] - b[0]) * 111_320 * Math.cos((b[1] * Math.PI) / 180), (b[3] - b[1]) * 110_770);
const JOIN_M = 80;
/** 頭尾相接的路段算同一條。回傳每個路段屬於哪一條；sameLook 時顏色不同的不算相接 */
function joined(segs: ActiveSegment[], box: Bounds[], sameLook: boolean): (i: number) => number {
  const ends = segs.map((s) => linesOf(s).flatMap((l) => [l[0]!, l.at(-1)!])), group = segs.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : root(group[i]!)), near = (p: Position, q: Position) => Math.abs(p[1]! - q[1]!) < 0.001 && Math.hypot((p[0]! - q[0]!) * 101_000, (p[1]! - q[1]!) * 110_770) < JOIN_M;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    if ((sameLook && segs[i]!.bicycleAccess !== segs[j]!.bicycleAccess) || root(i) === root(j)) continue; const a = box[i]!, b = box[j]!; if (a[0] > b[2] + 0.001 || b[0] > a[2] + 0.001 || a[1] > b[3] + 0.001 || b[1] > a[3] + 0.001) continue;
    if (ends[i]!.some((p) => linesOf(segs[j]!).some((l) => l.some((q) => near(p, q)))) || ends[j]!.some((p) => linesOf(segs[i]!).some((l) => l.some((q) => near(p, q))))) group[root(j)] = root(i);
  }
  return root;
}
/** 每個路段從哪個縮放層級開始畫線；0 代表一直都畫。同一筆裡頭尾相接、顏色相同的當成一整條 */
export function realFrom(item: ActiveClosure): number[] {
  const box = item.segments.map(boundsOfSegment), root = joined(item.segments, box, true);
  return item.segments.map((_, i) => fromOf(merge(box.filter((_b, j) => root(j) === root(i)))!));
}
function fromOf(b: Bounds): number {
  const m = Math.max(sizeM(b), 1), at = (px: number) => Math.ceil(Math.log2((px * EARTH * Math.cos((b[1] * Math.PI) / 180)) / (TILE * m))), z = at(LINE_PX.city);
  return z <= SIGN_ZOOMS.min ? 0 : z <= LEVELS.street ? z : Math.min(Math.max(LEVELS.street, at(LINE_PX.street)), SIGN_ZOOMS.max);
}
const lengthOf = (l: Position[]) => l.slice(1).reduce((n, p, i) => n + Math.hypot(p[0]! - l[i]![0]!, p[1]! - l[i]![1]!), 0);
/** 最長那條線的中點；區域取外框中心 */
export function middle(s: ActiveSegment): [number, number] {
  if (s.segment.geometry.type.endsWith("Polygon")) { const c = boundsOfSegment(s); return [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]; }
  const line = linesOf(s).reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a)), half = lengthOf(line) / 2; let run = 0;
  for (let i = 1; i < line.length; i++) { const a = line[i - 1]!, b = line[i]!, n = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); if (run + n >= half && n) { const f = (half - run) / n; return [a[0]! + (b[0]! - a[0]!) * f, a[1]! + (b[1]! - a[1]!) * f]; } run += n; }
  return [line.at(-1)![0]!, line.at(-1)![1]!];
}

/** 路牌本體相對於尖角可以移動的位置（原始大小的像素），前面的優先 */
export const SHIFTS = [[0, 0], [11, 0], [-11, 0], [0, 13], [11, 13], [-11, 13], [0, 22], [11, 22], [-11, 22], [0, 36], [11, 36], [-11, 36], [0, 50]] as const;
type Name = readonly number[]; /** [經度, 緯度, 字數, 種類]，見 scripts/build-map-labels.ts */
type Box = [x0: number, y0: number, x1: number, y1: number];
/** 底圖地名在這個縮放層級大約佔的位置。字級照 OpenFreeMap positron 樣式，抓寬一點 */
function nameBoxes(names: readonly Name[], z: number): Box[] {
  return names.flatMap((n) => {
    if (n[3] === 1 ? z < 8 : n[3] === 2 && z < 10) return [];
    const size = n[3] === 0 ? Math.min(18, 13 + (z - 7) * 1.25) : Math.min(14, 12 + (z - 7) * 0.5), [x, y] = pixel(n, z), half = (n[2]! * size) / 2 + 2;
    return [[x - half, y - size * 1.5, x + half, y + 3] as Box];
  });
}
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function shiftFor(x: number, y: number, scale: number, names: Box[]): number {
  const near = names.filter((b) => b[0] < x + 50 && b[2] > x - 50 && b[1] < y + 20 && b[3] > y - 70); let best = 0, least = Infinity;
  for (const [i, [dx, up]] of SHIFTS.entries()) {
    const body: Box = [x + (dx - 15) * scale, y - (30 + up) * scale, x + (dx + 15) * scale, y - (4 + up) * scale], stem: Box = [x - 1.5, body[3], x + 1.5, y], cost = near.reduce((n, b) => n + overlap(body, b) + overlap(stem, b), 0);
    if (cost < least - 1) { least = cost; best = i; } if (least < 1) break;
  }
  return best;
}

export type SignProps = { sign: true; z: number; ids: string; n: number; ride: Ride; hollow: boolean; shift: number; rank: number; /** 看街道時寫的路名和時間 */ tag: string };
type Spot = { id: string; at: [number, number]; ride: Ride; hollow: boolean; rank: number; seg: ActiveSegment; item: ActiveClosure; long: number; /** 可以騎的：畫出線以後就不用圓點 */ until: number };
const SIZE = new WeakMap<ActiveClosure, Spot[]>();
/** 一筆封路可以放路牌的位置。只放在代表整筆結論的路段：部分不能騎的放在不能騎或只能牽行的那幾段，不會放到可以騎的路上。嚴重的在前，一樣嚴重的長的在前 */
function spotsOf(item: ActiveClosure): Spot[] {
  const had = SIZE.get(item); if (had) return had;
  const segs = item.segments, box = segs.map(boundsOfSegment), root = joined(segs, box, false), from = realFrom(item), ride = rideOf(item), sure = certaintyOf(item.closure), rank = RIDES.indexOf(ride) * 2 + (sure === "sure" ? 0 : 1);
  const grade = segs.map((s) => RIDES.indexOf(rideOfSegment(s))), long = box.map(sizeM), drawn = segs.map((_, i) => i).filter((i) => long[i]! > 1), first = (a: number, b: number) => grade[a]! - grade[b]! || long[b]! - long[a]!;
  const limit = ride === "caution" ? RIDES.indexOf("caution") : Math.min(...drawn.map((i) => grade[i]!)), main = drawn.filter((i) => grade[i]! <= limit);
  // 該放的路段都只是一個點、畫不出來時，退回最長的
  const use = main.length ? main : [long.indexOf(Math.max(...long))], best = new Map<number, number>(); for (const i of use) { const r = root(i), b = best.get(r); if (b === undefined || first(i, b) < 0) best.set(r, i); }
  const out = [...best.values()].sort(first).map((i): Spot => ({ id: item.closure.id, at: middle(segs[i]!), ride, hollow: sure !== "sure", rank, seg: segs[i]!, item, long: long[i]!, until: ride === "open" ? from[i]! : Infinity }));
  SIZE.set(item, out); return out;
}
type Group = { x: number; y: number; first: Spot; ids: Set<string> };
function groupsAt(spots: Spot[][], z: number): Group[] {
  const own: { x: number; y: number; s: Spot }[] = [], gap = 32 * (z >= LEVELS.street ? SIGN_SCALE.street : SIGN_SCALE.city), groups: Group[] = [];
  for (const list of spots) { const mine: [number, number][] = []; for (const s of list) { const [x, y] = pixel(s.at, z); if (mine.every(([a, b]) => Math.hypot(a - x, b - y) >= SPREAD)) { mine.push([x, y]); own.push({ x, y, s }); } } }
  for (const { x, y, s } of own.sort((a, b) => a.s.rank - b.s.rank || b.s.long - a.s.long)) { const g = groups.find((k) => Math.abs(k.x - x) < gap && Math.abs(k.y - y) < gap); if (g) g.ids.add(s.id); else groups.push({ x, y, first: s, ids: new Set([s.id]) }); }
  return groups;
}
/** 即時封閉可能沒有座標，或只有一個代表點（線的兩端是同一點） */
const placed = (i: ActiveClosure) => i.segments.some((s) => linesOf(s).some((l) => l.length)), drawable = (s: ActiveSegment) => linesOf(s).some((l) => l.length > 2 || (l.length === 2 && (l[0]![0] !== l[1]![0] || l[0]![1] !== l[1]![1])));
/** 每個縮放層級的路牌。同一處有好幾筆只放一個，顏色取最嚴重的，點下去再列出全部 */
export function signs(items: ActiveClosure[], names: readonly Name[] = [], tag: (item: ActiveClosure, s: ActiveSegment, more: number) => string = () => ""): Feature[] {
  const spots = items.filter(placed).map(spotsOf), out: Feature[] = [];
  for (let z = SIGN_ZOOMS.min; z <= SIGN_ZOOMS.max; z++) {
    const boxes = names.length ? nameBoxes(names, z) : [], scale = z >= LEVELS.street ? SIGN_SCALE.street : SIGN_SCALE.city;
    for (const { x, y, first: s, ids } of groupsAt(spots, z)) {
      if (s.until <= z) continue;
      out.push({ type: "Feature", geometry: { type: "Point", coordinates: s.at }, properties: { sign: true, z, ids: [...ids].join(), n: ids.size, ride: s.ride, hollow: s.hollow, shift: boxes.length ? shiftFor(x, y, scale, boxes) : 0, rank: 9 - s.rank, tag: z >= LEVELS.street ? tag(s.item, s.seg, ids.size - 1) : "" } satisfies SignProps });
    }
  }
  return out;
}
/** 線和區域。顏色依個別路段 */
export function lines(items: ActiveClosure[]): Feature[] {
  return items.filter((i) => i.closure.verification !== "live" || i.segments.every(drawable)).flatMap((item) => { const from = realFrom(item), sure = certaintyOf(item.closure), live = item.closure.verification === "live"; return item.segments.map((s, k): Feature => ({ type: "Feature", geometry: s.segment.geometry, properties: { line: true, ids: item.closure.id, from: from[k], ride: rideOfSegment(s), dash: sure !== "sure", live, area: s.segment.geometry.type.endsWith("Polygon") } })); });
}
