// 從台灣整包 OSM 檔取出雙北桃園的道路和縣市界線。
import type { LngLat } from "../src/lib/gpx.ts";
import { TILE } from "../src/lib/roads.ts";
import { PbfError, readPbf, type OsmRelation } from "./osm-pbf.ts";

export type Row = [id: number, name: string, cycle: 0 | 1, line: LngLat[]];
export type Area = LngLat[][][];
/** 比三市略大，邊界和鄰接道路都在裡面 */
const BOX = [120.5, 24.2, 122.6, 25.9] as const, CITIES = ["臺北市", "新北市", "桃園市"];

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
export function importOsm(file: string): { rows: Row[]; area: Area } {
  const nodes = new Nodes(), rows: Row[] = [], cities = new Map<string, OsmRelation>();
  readPbf(file, {
    node: (id, x, y) => { if (x >= BOX[0] && x <= BOX[2] && y >= BOX[1] && y <= BOX[3]) nodes.add(id, x, y); },
    way: (w) => { if (!w.tags.highway) return; const r = roadRow(w.id, w.tags, w.refs.flatMap((n) => { const p = nodes.get(n); return p ? [p] : []; })); if (r) rows.push(r); },
    relation: (r) => { const name = r.tags.name?.replace("台", "臺"); if (r.tags.boundary === "administrative" && r.tags.admin_level === "4" && name && CITIES.includes(name)) cities.set(name, r); },
  });
  const missing = CITIES.filter((c) => !cities.has(c)); if (missing.length) throw new PbfError(`檔案裡找不到${missing.join("、")}的界線，請確認下載的是台灣`);
  // 界線的線段不一定有標籤，知道編號後再讀一次
  const need = new Set([...cities.values()].flatMap((r) => r.members.filter((m) => m.type === "way").map((m) => m.id))), lines = new Map<number, LngLat[]>();
  readPbf(file, { way: (w) => { if (need.has(w.id)) lines.set(w.id, w.refs.map((n) => { const p = nodes.get(n); if (!p) throw new PbfError("縣市界線缺少節點，無法匯入"); return p; })); } });
  const area = CITIES.flatMap((c) => {
    const w = (role: string) => rings(cities.get(c)!.members.filter((m) => m.type === "way" && (m.role || "outer") === role).map((m) => { const l = lines.get(m.id); if (!l) throw new PbfError(`${c}的界線不完整，無法匯入`); return l; })), inner = w("inner");
    return w("outer").map((o) => [o, ...inner.filter((i) => inRing(o, i[0]!))]);
  });
  return { rows, area };
}

const KX = 111_320 * Math.cos((25 * Math.PI) / 180), KY = 110_770, TOLERANCE = 40;
const off = (p: LngLat, a: LngLat, b: LngLat) => { const x = (p[0] - a[0]) * KX, y = (p[1] - a[1]) * KY, dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY, l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, (x * dx + y * dy) / l)) : 0; return Math.hypot(x - f * dx, y - f * dy); };
function simplify(p: LngLat[]): LngLat[] { if (p.length < 3) return p; let k = 0, m = 0; for (let i = 1; i < p.length - 1; i++) { const d = off(p[i]!, p[0]!, p.at(-1)!); if (d > m) { m = d; k = i; } } return m > TOLERANCE ? [...simplify(p.slice(0, k + 1)).slice(0, -1), ...simplify(p.slice(k))] : [p[0]!, p.at(-1)!]; }
/** 每條邊界各自簡化再接起來，相鄰縣市的共用邊才會一致 */
export function rings(members: LngLat[][]): LngLat[][] {
  const eq = (a: LngLat, b: LngLat) => a[0] === b[0] && a[1] === b[1], ways = members.map((m) => simplify(m.map(([x, y]): LngLat => [+x.toFixed(5), +y.toFixed(5)]))), out: LngLat[][] = [];
  while (ways.length) {
    let r = ways.pop()!;
    while (!eq(r[0]!, r.at(-1)!)) { const end = r.at(-1)!, i = ways.findIndex((w) => eq(w[0]!, end) || eq(w.at(-1)!, end)); if (i < 0) throw new PbfError("縣市界線沒有閉合，無法匯入"); const w = ways.splice(i, 1)[0]!; r = [...r, ...(eq(w[0]!, end) ? w : w.reverse()).slice(1)]; }
    if (r.length > 3) out.push(r);
  }
  return out;
}
export const inRing = (ring: LngLat[], [x, y]: LngLat) => ring.reduce((c, a, i) => { const b = ring[(i + 1) % ring.length]!; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c; }, false);

function cells(line: LngLat[]): Set<string> {
  const keys = new Set<string>();
  line.forEach((p, i) => { const q = line[i - 1] ?? p; for (let x = Math.floor(Math.min(p[0], q[0]) / TILE); x <= Math.floor(Math.max(p[0], q[0]) / TILE); x++) for (let y = Math.floor(Math.min(p[1], q[1]) / TILE); y <= Math.floor(Math.max(p[1], q[1]) / TILE); y++) keys.add(`${x}_${y}`); });
  return keys;
}
/** 切成小格；只留三市範圍和外圍一格，跨縣市的路才接得起來 */
export function tile(rows: Row[], area: Area): Map<string, Row[]> {
  const inside = new Set<string>(), keep = new Set<string>();
  for (const poly of area) {
    for (const r of poly) for (const k of cells(r)) inside.add(k);
    const o = poly[0]!, x = o.map((p) => p[0]), y = o.map((p) => p[1]);
    for (let i = Math.floor(Math.min(...x) / TILE); i <= Math.max(...x) / TILE; i++) for (let j = Math.floor(Math.min(...y) / TILE); j <= Math.max(...y) / TILE; j++) if (inRing(o, [(i + 0.5) * TILE, (j + 0.5) * TILE])) inside.add(`${i}_${j}`);
  }
  for (const k of inside) { const [x, y] = k.split("_").map(Number) as [number, number]; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) keep.add(`${x + i}_${y + j}`); }
  const out = new Map<string, Row[]>();
  for (const r of rows) for (const k of cells(r[3])) if (keep.has(k)) { const l = out.get(k); if (l) l.push(r); else out.set(k, [r]); }
  return out;
}
