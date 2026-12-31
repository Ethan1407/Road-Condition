// 座標在哪個縣市。界線 259 KB，只給伺服器、腳本和路線檢查的 Worker 用，不要放進首頁。
import type { Position } from "geojson";
import { COUNTY_CODES, type CountyCode } from "./counties.ts";
import data from "./counties.json" with { type: "json" };

type Ring = [number, number][];
const M = 111_320, areas = COUNTY_CODES.map((code) => {
  const rings = (data as unknown as Record<string, Ring[]>)[code]!, xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  return { code, rings: rings.map((r) => ({ r, w: min(r, 0), e: max(r, 0), s: min(r, 1), n: max(r, 1) })), box: [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))] as const };
});
function min(r: Ring, i: 0 | 1) { return r.reduce((n, p) => Math.min(n, p[i]), Infinity); }
function max(r: Ring, i: 0 | 1) { return r.reduce((n, p) => Math.max(n, p[i]), -Infinity); }

/** slackM：簡化過的海岸線會切掉一點陸地，河口和海邊的點離界線在這個距離內也算。0 就是嚴格判斷 */
export function countyAt(p: Position, slackM = 0): CountyCode | null {
  const x = p[0]!, y = p[1]!;
  for (const a of areas) {
    if (x < a.box[0] || x > a.box[2] || y < a.box[1] || y > a.box[3]) continue;
    let inside = false;
    for (const { r, w, e, s, n } of a.rings) {
      if (x < w || x > e || y < s || y > n) continue;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i]!, [xj, yj] = r[j]!; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; }
    }
    if (inside) return a.code;
  }
  if (!slackM) return null;
  let best: CountyCode | null = null, near = slackM; const kx = M * Math.cos((y * Math.PI) / 180), d = slackM / 90_000;
  for (const a of areas) {
    if (x < a.box[0] - d || x > a.box[2] + d || y < a.box[1] - d || y > a.box[3] + d) continue;
    for (const { r, w, e, s, n } of a.rings) {
      if (x < w - d || x > e + d || y < s - d || y > n + d) continue;
      for (let i = 1; i < r.length; i++) {
        const ax = (r[i - 1]![0] - x) * kx, ay = (r[i - 1]![1] - y) * M, dx = (r[i]![0] - x) * kx - ax, dy = (r[i]![1] - y) * M - ay, l = dx * dx + dy * dy || 1, f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)), m = Math.hypot(ax + f * dx, ay + f * dy);
        if (m < near) { near = m; best = a.code; }
      }
    }
  }
  return best;
}
/** 線或面經過的縣市，依出現順序 */
export function countiesOf(points: Position[], slackM = 300): CountyCode[] { return [...new Set(points.flatMap((p) => countyAt(p, slackM) ?? []))]; }
