// 省道里程換成路段。線形由 scripts/build-km.ts 產生；純計算，不碰檔案，測試可以用假的線形。
import { meters, type LngLat } from "./gpx.ts";

/** 每條省道一或多段連續的線，每三個數字是一點（里程公尺、經度、緯度 ×1e5，和前一點的差） */
export type KmFile = Record<string, number[][]>;
/** 文字裡的省道編號：「台14甲線」→「14甲」 */
export function roadRef(text: string): string | null { const m = /[台臺]\s*(\d{1,2})\s*([甲乙丙丁戊己]?)\s*線/.exec(text); return m ? m[1]! + m[2]! : null; }
/** 「18K+0~32K+781」→ 公尺。寫法不認得就是 null；只有一個點時起訖相同 */
export function kmRange(text: string): { from: number; to: number } | null {
  const one = "(\\d{1,3})\\s*[Kk]\\s*(?:\\+\\s*(\\d{1,3}))?", m = new RegExp(`${one}\\s*(?:[~～\\-－至到]\\s*${one})?`).exec(text); if (!m) return null;
  const a = +m[1]! * 1000 + +(m[2] ?? 0), b = m[3] === undefined ? a : +m[3] * 1000 + +(m[4] ?? 0); return { from: Math.min(a, b), to: Math.max(a, b) };
}
type Dot = [number, LngLat];
const decode = (l: number[]): Dot[] => { const out: Dot[] = []; let m = 0, x = 0, y = 0; for (let i = 0; i + 2 < l.length; i += 3) { m += l[i]!; x += l[i + 1]!; y += l[i + 2]!; out.push([m, [x / 1e5, y / 1e5]]); } return out; };
const lerp = (a: Dot, b: Dot, m: number): LngLat => { const f = (m - a[0]) / (b[0] - a[0] || 1); return [+(a[1][0] + (b[1][0] - a[1][0]) * f).toFixed(5), +(a[1][1] + (b[1][1] - a[1][1]) * f).toFixed(5)]; };
/** 起訖差多少公尺以內，可以用線的端點代替（路線起點和終點常常沒有里程牌） */
const END_M = 600, /** 封閉只寫一個公里數時，前後各畫這麼長 */ SPOT_M = 150;
/** 代表點離換算出來的路段太遠，表示里程對不上，不能用 */
const POINT_M = 1500;

/** 起訖里程都落在同一段連續的線上才算換算成功；中間缺一截就回傳 null，不能漏畫 */
export function kmLine(file: KmFile, ref: string, range: { from: number; to: number }, point: LngLat | null = null): LngLat[] | null {
  const spot = range.to - range.from < 2 * SPOT_M ? SPOT_M : 0, from = range.from - spot, to = range.to + spot;
  for (const raw of file[ref] ?? []) {
    const l = decode(raw), first = l[0]!, last = l.at(-1)!; if (range.from < first[0] - END_M || range.to > last[0] + END_M) continue;
    const a = Math.max(from, first[0]), b = Math.min(to, last[0]); if (b - a < 20) continue;
    const out: LngLat[] = []; for (let i = 1; i < l.length; i++) { const p = l[i - 1]!, q = l[i]!; if (q[0] <= a || p[0] >= b) continue; if (!out.length) out.push(p[0] < a ? lerp(p, q, a) : p[1]); out.push(q[0] > b ? lerp(p, q, b) : q[1]); }
    if (out.length < 2 || (point && !near(out, point, POINT_M))) return null; return out;
  }
  return null;
}
/** 整條省道的線形，換算失敗時用來判斷路線有沒有經過同一條路 */
export const wholeRoad = (file: KmFile, ref: string): LngLat[][] => (file[ref] ?? []).map((l) => decode(l).map((d) => d[1]));
function near(line: LngLat[], p: LngLat, max: number): boolean {
  const kx = Math.cos((p[1] * Math.PI) / 180);
  return line.some((b, i) => { if (!i) return meters(b, p) <= max; const a = line[i - 1]!, ax = (a[0] - p[0]) * kx, ay = a[1] - p[1], dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; return meters([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], p) <= max; });
}
