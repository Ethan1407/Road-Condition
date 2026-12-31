// 從台灣整包 OSM 檔取出全台的道路。縣市判斷用 src/lib/counties.json，不從這裡取界線。
import type { LngLat } from "../src/lib/gpx.ts";
import { TILE } from "../src/lib/roads.ts";
import { PbfError, readPbf } from "./osm-pbf.ts";

export type Row = [id: number, name: string, cycle: 0 | 1, line: LngLat[]];

/** 不收汽車專用道路，也不收施工中和規劃中的；步道只收標示可騎車的 */
export function roadRow(id: number, t: Record<string, string>, line: LngLat[]): Row | null {
  const h = t.highway;
  if (!h || line.length < 2 || /^(motorway|motorway_link|construction|proposed|corridor|elevator|steps|raceway|platform)$/.test(h) || t.motorroad === "yes") return null;
  const walk = h === "path" || h === "footway" || h === "pedestrian", cycle = h === "cycleway" || (walk && t.bicycle !== undefined && t.bicycle !== "no");
  return walk && !cycle ? null : [id, t.name ?? t.ref ?? "", cycle ? 1 : 0, line];
}
/** 節點有上千萬個，用固定型別的陣列存，再用二分搜尋 */
class Nodes {
  private id = new Float64Array(1 << 20); private xy = new Float64Array(1 << 21); private n = 0;
  add(id: number, x: number, y: number) {
    if (this.n && id <= this.id[this.n - 1]!) throw new PbfError("節點沒有依編號排序，無法匯入");
    if (this.n === this.id.length) { const a = new Float64Array(this.n * 2), b = new Float64Array(this.n * 4); a.set(this.id); b.set(this.xy); this.id = a; this.xy = b; }
    this.id[this.n] = id; this.xy[this.n * 2] = x; this.xy[this.n++ * 2 + 1] = y;
  }
  get(id: number): LngLat | undefined { let lo = 0, hi = this.n - 1; while (lo <= hi) { const m = (lo + hi) >> 1, v = this.id[m]!; if (v === id) return [this.xy[m * 2]!, this.xy[m * 2 + 1]!]; if (v < id) lo = m + 1; else hi = m - 1; } return undefined; }
}
export function importOsm(file: string): { rows: Row[] } {
  const nodes = new Nodes(), rows: Row[] = [];
  readPbf(file, {
    node: (id, x, y) => nodes.add(id, x, y),
    way: (w) => { if (!w.tags.highway) return; const r = roadRow(w.id, w.tags, w.refs.flatMap((n) => { const p = nodes.get(n); return p ? [p] : []; })); if (r) rows.push(r); },
  });
  return { rows };
}
export const inRing = (ring: LngLat[], [x, y]: LngLat) => ring.reduce((c, a, i) => { const b = ring[(i + 1) % ring.length]!; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c; }, false);

function cells(line: LngLat[]): Set<string> {
  const keys = new Set<string>();
  line.forEach((p, i) => { const q = line[i - 1] ?? p; for (let x = Math.floor(Math.min(p[0], q[0]) / TILE); x <= Math.floor(Math.max(p[0], q[0]) / TILE); x++) for (let y = Math.floor(Math.min(p[1], q[1]) / TILE); y <= Math.floor(Math.max(p[1], q[1]) / TILE); y++) keys.add(`${x}_${y}`); });
  return keys;
}
/** 切成小格，跨格的路每一格都有一份 */
export function tile(rows: Row[]): Map<string, Row[]> {
  const out = new Map<string, Row[]>();
  for (const r of rows) for (const k of cells(r[3])) { const l = out.get(k); if (l) l.push(r); else out.set(k, [r]); }
  return out;
}
