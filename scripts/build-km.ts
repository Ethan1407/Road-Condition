// npm run km：由 OpenStreetMap 的省道路線和里程牌，做出「幾公里在哪裡」的線形，給即時封閉換算路段用。
// 先執行 npm run overture segment infrastructure。結果放在 src/lib/road-km.json，只有伺服器會讀。
import fs from "node:fs";
import { meters, type LngLat } from "../src/lib/gpx.ts";
import { roadRef } from "../src/lib/road-km.ts";
import { rows } from "./overture.ts";

type Seg = { geometry: { coordinates: LngLat[]; type: string }; routes: { network: string | null; ref: string | null; name: string | null }[] | null };
type Mark = { class: string; geometry: { coordinates: LngLat }; source_tags: Record<string, string> | null };
const OUT = "src/lib/road-km.json", CELL = 0.005, SNAP_M = 70, AHEAD = 10;
/** 兩個里程牌之間，實際路長和里程差多少以內才相信 */
const fits = (len: number, dm: number) => Math.abs(len - dm) <= Math.max(120, dm * 0.12);

export function parseKm(s: string): number | null { const m = /^\s*(\d{1,3})(?:\.(\d{1,3}))?\s*[kK]?\s*(?:\+\s*(\d{1,3}))?\s*$/.exec(s); if (!m) return null; return +m[1]! * 1000 + (m[3] ? +m[3] : m[2] ? Math.round(+`0.${m[2]}` * 1000) : 0); }

/** 點到線段的投影：位置比例、距離、座標 */
function project(p: LngLat, a: LngLat, b: LngLat) { const kx = Math.cos((p[1] * Math.PI) / 180), ax = (a[0] - p[0]) * kx, ay = a[1] - p[1], dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, q: LngLat = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; return { f, q, d: meters(p, q) }; }

type Spot = { m: number; snaps: { a: number; b: number; da: number; db: number; q: LngLat; d: number }[] };
function chains(lines: LngLat[][], marks: { m: number; at: LngLat }[]): [number, LngLat][][] {
  const ids = new Map<string, number>(), pts: LngLat[] = [], next: Map<number, number>[] = [], grid = new Map<string, [number, number][]>();
  const node = (p: LngLat) => { const k = p.map((v) => v.toFixed(6)).join(); let i = ids.get(k); if (i === undefined) { i = pts.push(p) - 1; ids.set(k, i); next.push(new Map()); } return i; };
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const a = node(l[i - 1]!), b = node(l[i]!); if (a === b || next[a]!.has(b)) continue; const d = meters(pts[a]!, pts[b]!); next[a]!.set(b, d); next[b]!.set(a, d);
    for (let x = Math.floor(Math.min(pts[a]![0], pts[b]![0]) / CELL); x <= Math.floor(Math.max(pts[a]![0], pts[b]![0]) / CELL); x++) for (let y = Math.floor(Math.min(pts[a]![1], pts[b]![1]) / CELL); y <= Math.floor(Math.max(pts[a]![1], pts[b]![1]) / CELL); y++) { const k = `${x},${y}`; grid.set(k, [...(grid.get(k) ?? []), [a, b]]); }
  }
  const spots: Spot[] = marks.map(({ m, at }) => {
    const near = new Map<string, Spot["snaps"][number]>();
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [a, b] of grid.get(`${Math.floor(at[0] / CELL) + dx},${Math.floor(at[1] / CELL) + dy}`) ?? []) { const r = project(at, pts[a]!, pts[b]!); if (r.d <= SNAP_M) near.set(`${a},${b}`, { a, b, da: meters(pts[a]!, r.q), db: meters(pts[b]!, r.q), q: r.q, d: r.d }); }
    return { m, snaps: [...near.values()].sort((x, y) => x.d - y.d).slice(0, 4) };
  }).filter((s) => s.snaps.length).sort((a, b) => a.m - b.m);
  /** 從一個位置往外走，找到後面幾個里程牌的路徑 */
  const reach = (from: Spot["snaps"][number], max: number) => {
    const dist = new Map<number, number>([[from.a, from.da], [from.b, from.db]]), prev = new Map<number, number>(), open = new Set([from.a, from.b]), done = new Set<number>();
    while (open.size) { let u = -1, best = Infinity; for (const i of open) if (dist.get(i)! < best) { best = dist.get(i)!; u = i; } open.delete(u); done.add(u); if (best > max) break; for (const [v, d] of next[u]!) if (!done.has(v) && best + d < (dist.get(v) ?? Infinity)) { dist.set(v, best + d); prev.set(v, u); open.add(v); } }
    return { dist, prev };
  };
  const n = spots.length, score = new Float64Array(n), back: ({ i: number; path: LngLat[] } | null)[] = Array.from({ length: n }, () => null);
  for (let i = 0; i < n; i++) for (const from of spots[i]!.snaps.slice(0, 2)) {
    const ahead = spots.slice(i + 1, i + 1 + AHEAD).filter((s) => s.m > spots[i]!.m && s.m - spots[i]!.m <= 6000); if (!ahead.length) continue;
    const r = reach(from, (ahead.at(-1)!.m - spots[i]!.m) * 1.12 + 300);
    for (const s of ahead) {
      const j = spots.indexOf(s), dm = s.m - spots[i]!.m; let hit: { len: number; end: number; q: LngLat } | null = null;
      for (const t of s.snaps) { const same = (t.a === from.a && t.b === from.b) || (t.a === from.b && t.b === from.a); for (const [e, d] of [[t.a, t.da], [t.b, t.db]] as const) { const x = same ? meters(from.q, t.q) : (r.dist.get(e) ?? Infinity) + d; if (x < (hit?.len ?? Infinity)) hit = { len: x, end: same ? -1 : e, q: t.q }; } }
      if (!hit || !fits(hit.len, dm)) continue;
      // 走得到的里程越長越好；里程和路長差越多扣越多；略過中間的牌子也扣一點
      const s2 = score[i]! + dm - Math.abs(hit.len - dm) * 2 - (j - i - 1) * 20; if (s2 <= score[j]!) continue;
      const path: LngLat[] = [hit.q]; for (let u: number | undefined = hit.end; u !== undefined && u >= 0; u = r.prev.get(u)) path.push(pts[u]!); path.push(from.q); score[j] = s2; back[j] = { i, path: path.reverse() };
    }
  }
  // 從分數最高的往回走；剩下還沒用到、里程不重疊的再各自成一段
  const out: [number, LngLat][][] = [], used: [number, number][] = [], order = [...score.keys()].sort((a, b) => score[b]! - score[a]!);
  for (const last of order) {
    if (score[last]! < 400) break; const legs: { from: number; to: number; path: LngLat[] }[] = [];
    for (let j = last; back[j];) { const b: { i: number; path: LngLat[] } = back[j]!, leg = { from: spots[b.i]!.m, to: spots[j]!.m, path: b.path }; if (used.some(([x, y]) => leg.from < y && leg.to > x)) break; legs.unshift(leg); j = b.i; }
    if (!legs.length) continue; used.push([legs[0]!.from, legs.at(-1)!.to]);
    const line: [number, LngLat][] = [];
    for (const g of legs) { const d = [0]; for (let i = 1; i < g.path.length; i++) d.push(d[i - 1]! + meters(g.path[i - 1]!, g.path[i]!)); g.path.forEach((p, i) => { const m = g.from + ((g.to - g.from) * d[i]!) / (d.at(-1)! || 1); if (!line.length || m > line.at(-1)![0]) line.push([m, p]); }); }
    out.push(line);
  }
  return out.sort((a, b) => a[0]![0] - b[0]![0]);
}
/** 去掉幾乎在直線上的點（里程和位置都不能偏） */
function thin(l: [number, LngLat][], tol = 4): [number, LngLat][] {
  const keep = new Set([0, l.length - 1]), todo: [number, number][] = [[0, l.length - 1]];
  while (todo.length) { const [a, b] = todo.pop()!; let worst = tol, at = -1; for (let i = a + 1; i < b; i++) { const f = (l[i]![0] - l[a]![0]) / (l[b]![0] - l[a]![0]), q: LngLat = [l[a]![1][0] + (l[b]![1][0] - l[a]![1][0]) * f, l[a]![1][1] + (l[b]![1][1] - l[a]![1][1]) * f], d = Math.max(project(l[i]![1], l[a]![1], l[b]![1]).d, meters(l[i]![1], q) / 8); if (d > worst) { worst = d; at = i; } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); } }
  return l.filter((_, i) => keep.has(i));
}

if (process.argv[1]?.endsWith("build-km.ts")) {
  const lines = new Map<string, LngLat[][]>(), marks = new Map<string, { m: number; at: LngLat }[]>(), push = <T,>(m: Map<string, T[]>, k: string, v: T) => void (m.get(k)?.push(v) ?? m.set(k, [v]));
  for (const r of rows<Seg>("segment")) { if (r.geometry.type !== "LineString") continue; for (const k of new Set((r.routes ?? []).filter((x) => x.network === "TW:provincial").map((x) => roadRef(x.name ?? "") ?? roadRef(`台${x.ref}線`)))) if (k) push(lines, k, r.geometry.coordinates); }
  for (const r of rows<Mark>("infrastructure")) { const t = r.source_tags; if (r.class !== "milestone" || !t?.distance || !t.network) continue; const k = roadRef(t.network), m = parseKm(t.distance); if (k && m !== null) push(marks, k, { m, at: r.geometry.coordinates }); }
  const out: Record<string, number[][]> = {}, report: string[] = [];
  for (const k of [...lines.keys()].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b))) {
    const c = chains(lines.get(k)!, marks.get(k) ?? []).map((l) => thin(l)); if (!c.length) { report.push(`台${k} 換算不出（${marks.get(k)?.length ?? 0} 個里程牌）`); continue; }
    out[k] = c.map((l) => { let pm = 0, px = 0, py = 0; return l.flatMap(([m, p]) => { const v = [Math.round(m), Math.round(p[0] * 1e5), Math.round(p[1] * 1e5)] as const, d = [v[0] - pm, v[1] - px, v[2] - py]; [pm, px, py] = v; return d; }); });
    report.push(`台${k}　${marks.get(k)!.length} 牌　${c.map((l) => `${(l[0]![0] / 1000).toFixed(1)}–${(l.at(-1)![0] / 1000).toFixed(1)}`).join("、")}`);
  }
  fs.writeFileSync(OUT, JSON.stringify(out) + "\n"); console.log(report.join("\n")); console.log(`${OUT} ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
}
