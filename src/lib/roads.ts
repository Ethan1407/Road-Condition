// 「沿道路貼合」：只在本機審核工具使用。找不到就回報原因，絕不用直線代替。
import fs from "node:fs";
import path from "node:path";
import type { LngLat } from "./gpx.ts";

export type Way = { id: number; name: string; cycle: boolean; line: LngLat[] };
export type SnapMode = "road" | "cycle";
export type Snap = { ok: true; line: LngLat[]; names: string[] } | { ok: false; reason: string };
export const ROADS_DIR = ".cache/roads", TILE = 0.02;
const KX = 111_320 * Math.cos((25 * Math.PI) / 180), KY = 110_770, REACH = 60, MAX = 15_000;
const metres = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
const keyOf = (p: LngLat) => `${p[0]},${p[1]}`;
type Edge = { a: LngLat; b: LngLat; way: Way };
type Link = { to: string; cost: number; way: Way };

export class RoadNetwork {
  private load: (box: [number, number, number, number]) => Way[];
  constructor(load: (box: [number, number, number, number]) => Way[]) { this.load = load; }

  snap(from: LngLat, to: LngLat, mode: SnapMode): Snap {
    const d = metres(from, to);
    if (d > MAX) return { ok: false, reason: "兩點距離太遠，請在中間多點幾個點" };
    const pad = 0.01 + (d / KX) * 0.3, ways = this.load([Math.min(from[0], to[0]) - pad, Math.min(from[1], to[1]) - pad, Math.max(from[0], to[0]) + pad, Math.max(from[1], to[1]) + pad]);
    if (!ways.length) return { ok: false, reason: "這一帶沒有道路資料，請改用手動描線" };
    const s = nearest(ways, from, mode), t = nearest(ways, to, mode);
    if (!s || !t) return { ok: false, reason: `${!s ? "起點" : "終點"}附近沒有${mode === "cycle" ? "道路或自行車道" : "道路"}，請放大地圖再點，或改用手動描線` };

    const graph = new Map<string, Link[]>(), pos = new Map<string, LngLat>();
    const add = (a: LngLat, b: LngLat, way: Way) => {
      const ka = keyOf(a), kb = keyOf(b), cost = metres(a, b) * weight(way, mode); pos.set(ka, a); pos.set(kb, b);
      for (const [x, y] of [[ka, kb], [kb, ka]] as const) { const l = graph.get(x), link = { to: y, cost, way }; if (l) l.push(link); else graph.set(x, [link]); }
    };
    for (const w of ways) for (let i = 1; i < w.line.length; i++) add(w.line[i - 1]!, w.line[i]!, w);
    // 起訖點通常在路段中間，把投影點接上那條邊的兩端
    for (const q of [s, t]) { add(q.point, q.edge.a, q.edge.way); add(q.point, q.edge.b, q.edge.way); }
    if (s.edge.a === t.edge.a && s.edge.b === t.edge.b) add(s.point, t.point, s.edge.way);
    const found = shortest(graph, pos, keyOf(s.point), keyOf(t.point));
    if (!found) return { ok: false, reason: "兩點之間的道路接不起來，請在中間多點幾個點，或改用手動描線" };
    const line = found.keys.map((k) => pos.get(k)!).filter((p, i, a) => !i || keyOf(p) !== keyOf(a[i - 1]!)).map(([x, y]): LngLat => [+x.toFixed(6), +y.toFixed(6)]);
    if (line.length < 2) return { ok: false, reason: "兩點太近" };
    return { ok: true, line, names: found.ways.map((w) => w.name).filter((n, i, a) => n && n !== a[i - 1]) };
  }
}
const weight = (w: Way, mode: SnapMode) => (mode === "cycle" ? (w.cycle ? 1 : 2.5) : w.cycle ? 3 : 1);
function nearest(ways: Way[], p: LngLat, mode: SnapMode): { point: LngLat; edge: Edge } | null {
  let best = Infinity, out: { point: LngLat; edge: Edge } | null = null;
  for (const way of ways) for (let i = 1; i < way.line.length; i++) {
    const a = way.line[i - 1]!, b = way.line[i]!, dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY, l2 = dx * dx + dy * dy; if (!l2) continue;
    const f = Math.max(0, Math.min(1, ((p[0] - a[0]) * KX * dx + (p[1] - a[1]) * KY * dy) / l2)), point: LngLat = f === 0 ? a : f === 1 ? b : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const d = metres(p, point); if (d > REACH) continue;
    // 另一種道路要明顯比較近才選它
    const score = d + ((mode === "cycle") === way.cycle ? 0 : 25);
    if (score < best) { best = score; out = { point, edge: { a, b, way } }; }
  }
  return out;
}
function shortest(graph: Map<string, Link[]>, pos: Map<string, LngLat>, from: string, to: string): { keys: string[]; ways: Way[] } | null {
  const cost = new Map([[from, 0]]), prev = new Map<string, { key: string; way: Way }>(), done = new Set<string>(), heap: [number, string][] = [[0, from]], goal = pos.get(to)!;
  const push = (v: [number, string]) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[i]![0] <= heap[c]![0]) break; [heap[i], heap[c]] = [heap[c]!, heap[i]!]; i = c; } } return top; };
  while (heap.length) {
    const [, k] = pop(); if (k === to) break; if (done.has(k)) continue; done.add(k);
    for (const l of graph.get(k) ?? []) { const c = cost.get(k)! + l.cost; if (c < (cost.get(l.to) ?? Infinity)) { cost.set(l.to, c); prev.set(l.to, { key: k, way: l.way }); push([c + metres(pos.get(l.to)!, goal), l.to]); } }
  }
  if (from !== to && !prev.has(to)) return null;
  const keys = [to], ways: Way[] = [];
  while (keys[0] !== from) { const p = prev.get(keys[0]!)!; keys.unshift(p.key); ways.unshift(p.way); }
  return { keys, ways };
}

/** 從 npm run roads 產生的分格檔案讀取，只載入需要的格子 */
export function fileNetwork(dir = ROADS_DIR): RoadNetwork {
  const cache = new Map<string, Way[]>();
  return new RoadNetwork(([w, s, e, n]) => {
    const out = new Map<number, Way>();
    for (let x = Math.floor(w / TILE); x <= Math.floor(e / TILE); x++) for (let y = Math.floor(s / TILE); y <= Math.floor(n / TILE); y++) {
      const k = `${x}_${y}`; let list = cache.get(k);
      if (!list) { const f = path.join(dir, `${k}.json`); list = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as [number, string, 0 | 1, LngLat[]][]).map(([id, name, c, line]) => ({ id, name, cycle: c === 1, line })) : []; cache.set(k, list); }
      for (const v of list) out.set(v.id, v);
    }
    return [...out.values()];
  });
}
