"use client";
// 地圖上路牌、圓點、即時三角形和小標籤底的圖。外形和顏色都來自 ride.ts；只有瀏覽器會用到。
import { MAP_COLORS } from "./map.ts";
import { SHIFTS } from "./map-marks.ts";
import { RIDE, SIGN, type Ride } from "./ride.ts";
import type { Theme } from "./theme.ts";

const RATIO = 3, EDGE = 2;
type Look = { ride: Ride; hollow: boolean; shift: number; n: number };
export const iconOf = (o: Look): string => `sign|${o.ride}|${o.hollow ? 1 : 0}|${o.ride === "open" ? 0 : o.shift}|${Math.min(o.n, 100)}`;
/** 圖的範圍，以尖角為原點。預留外緣和右上角數字的空間，才不會被切掉 */
function frame({ ride, shift, n }: Look): { x: number; y: number; w: number; h: number; dx: number; up: number } {
  const [dx, up] = ride === "open" ? [0, 0] : SHIFTS[shift]!, badge = n > 1 ? 10 : 0, x = Math.min(-5, dx - 15 - EDGE), y = ride === "open" ? -9 - badge : -30 - up - EDGE - badge * 0.7;
  const right = Math.max(5, dx + 15 + EDGE + badge), bottom = ride === "open" ? 9 : 4; return { x, y, w: right - x, h: bottom - y, dx, up };
}
/** 透明的方塊，只用來讓底圖的次要地名讓開路牌本體。桿子經過的縣市名稱不用讓 */
export const blankImage = (): ImageData => new ImageData(32 * RATIO, 28 * RATIO);
/** 縣市標籤底下的透明方塊，讓底圖地名自動讓開。編號是 gap|寬|高 */
export const gapImage = (id: string): ImageData => { const [, w, h] = id.split("|").map(Number); return new ImageData(Math.max(1, Math.round(w! * RATIO)), Math.max(1, Math.round(h! * RATIO))); };
export const blankOffset = ({ shift }: Pick<Look, "shift">): [number, number] => { const [dx, up] = SHIFTS[shift]!; return [dx - 16, -31 - up]; };
/** icon-anchor 是左上角時要移動的距離 */
export const iconOffset = (o: Look): [number, number] => { const f = frame(o); return [f.x, f.y]; };
function draw(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): ImageData {
  const el = document.createElement("canvas"); el.width = Math.ceil(w * RATIO); el.height = Math.ceil(h * RATIO);
  const g = el.getContext("2d", { willReadFrequently: true })!; g.scale(RATIO, RATIO); paint(g); return g.getImageData(0, 0, el.width, el.height);
}
export function signImage(id: string, theme: Theme): ImageData {
  const [, ride, hollow, shift, n] = id.split("|") as [string, Ride, string, string, string], o: Look = { ride, hollow: hollow === "1", shift: +shift, n: +n }, f = frame(o), c = RIDE[ride][theme], m = MAP_COLORS[theme];
  return draw(f.w, f.h, (g) => {
    g.translate(-f.x, -f.y); g.lineJoin = "round";
    const fill = o.hollow ? m.paper : c.sign, edge = o.hollow ? c.ink : c.edge;
    if (ride === "open") { g.beginPath(); g.arc(0, 0, 6, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 2; g.strokeStyle = edge; g.stroke(); }
    else {
      const body = new Path2D(SIGN.body), whole = new Path2D(), at = f.up > 13 ? f.dx * 0.6 : Math.max(f.dx - 7, Math.min(f.dx + 7, 0)), foot = -4 - f.up;
      whole.addPath(body, new DOMMatrix().translate(f.dx, -f.up));
      // 升高的路牌用細桿子，下面的地名才看得到
      const half = f.up > 13 ? 1.5 : 4, tail = new Path2D(); tail.moveTo(at - half, foot - 0.5); tail.lineTo(half > 2 ? 0 : -0.6, 1); tail.lineTo(half > 2 ? 0 : 0.6, 1); tail.lineTo(at + half, foot - 0.5); tail.closePath();
      // 外緣先畫，再蓋上底色，本體和尖角之間才沒有接縫
      g.strokeStyle = edge; g.lineWidth = EDGE * 2; if (!o.hollow) { g.stroke(whole); g.stroke(tail); } else { g.strokeStyle = m.paper; g.lineWidth = EDGE * 2 + 1; g.stroke(whole); g.stroke(tail); g.strokeStyle = edge; g.lineWidth = EDGE * 1.6; g.stroke(whole); g.stroke(tail); }
      g.fillStyle = fill; g.fill(tail); g.fill(whole);
      g.save(); g.translate(f.dx, -f.up); g.fillStyle = o.hollow ? c.ink : c.symbol; g.fill(new Path2D(SIGN.symbol[ride])); g.restore();
    }
    if (o.n > 1) { // 右上角的方形數字
      const t = o.n > 99 ? "99+" : String(o.n), w = 8 + t.length * 7.5, x = (ride === "open" ? 6 : f.dx + 15) - w + 10, y = f.y + 1;
      g.beginPath(); g.roundRect(x, y, w, 15, 2.5); g.fillStyle = m.ink; g.fill(); g.lineWidth = 1.5; g.strokeStyle = m.paper; g.stroke();
      g.fillStyle = m.paper; g.font = "bold 12.5px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x + w / 2, y + 8);
    }
  });
}
/** 即時狀況只有代表點：三角形警示，不會和封路的路牌混淆 */
export function warnImage(on: boolean, theme: Theme): ImageData {
  const c = MAP_COLORS[theme], live = MAP_COLORS.light.live;
  return draw(36, 34, (g) => {
    g.beginPath(); g.moveTo(18, 4); g.lineTo(33, 30); g.lineTo(3, 30); g.closePath(); g.lineJoin = "round";
    g.strokeStyle = on ? c.ink : "#fff"; g.lineWidth = on ? 7 : 5; g.stroke(); g.fillStyle = live; g.fill(); g.strokeStyle = live; g.lineWidth = 2; g.stroke();
    g.fillStyle = "#fff"; g.fillRect(16.5, 13, 3, 9); g.fillRect(16.5, 24, 3, 3);
  });
}
/** 街道標籤的底，會跟著文字撐開 */
export const tagImage = (theme: Theme): ImageData => { const c = MAP_COLORS[theme]; return draw(20, 20, (g) => { g.beginPath(); g.roundRect(1, 1, 18, 18, 4); g.fillStyle = c.paper; g.fill(); g.lineWidth = 1; g.strokeStyle = theme === "dark" ? "#74858f" : "#9aa7af"; g.stroke(); }); };
export const TAG_STRETCH = { pixelRatio: RATIO, stretchX: [[24, 36]] as [number, number][], stretchY: [[24, 36]] as [number, number][], content: [18, 9, 42, 51] as [number, number, number, number] };
export const IMAGE = { pixelRatio: RATIO };
