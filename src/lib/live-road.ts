// 伺服器把省道即時封閉的公里數換成路段。線形檔 350 KB，不送到瀏覽器，只送出需要的那一段。
import { countiesOf } from "./county-at.ts";
import { meters, type LngLat } from "./gpx.ts";
import type { LiveItem } from "./live-types.ts";
import { kmLine, kmRange, roadRef, wholeRoad, type KmFile } from "./road-km.ts";

/** 公告說預定時間之後還要看情況才決定開放 */
const REOPEN = /(視|看|依|評估|確認).{0,10}(路況|情況|情形|狀況|天候|氣候|氣溫|現場|結冰).{0,14}(開放|通行|解除|決定|調整|延長)|(路況|情況|情形|狀況|天候|氣候|氣溫|結冰).{0,10}(再|決定|評估|是否).{0,10}(開放|通行|解除)|另行(公告|通知)|再(行)?(評估|公告|通知)/;
export type Located = Pick<LiveItem, "lines" | "road" | "counties" | "reopen">;
export function locate(file: KmFile, i: Pick<LiveItem, "title" | "reason" | "point" | "county">): Located {
  const ref = roadRef(i.title), range = kmRange(i.title), line = ref && range ? kmLine(file, ref, range, i.point) : null, road = !line && ref ? wholeRoad(file, ref).map((l) => thin(l)) : [];
  const counties = [...new Set([...(i.county ? [i.county] : []), ...(line ? countiesOf(line.filter((_, k) => k % 5 === 0 || k === line.length - 1)) : [])])];
  return { ...(line ? { lines: [line] } : {}), ...(road.length ? { road } : {}), ...(counties.length ? { counties } : {}), ...(REOPEN.test(i.reason) ? { reopen: true } : {}) };
}
/** 整條路只用來判斷有沒有經過，偏差 25 公尺以內就夠 */
function thin(l: LngLat[]): LngLat[] {
  const keep = new Set([0, l.length - 1]), todo: [number, number][] = [[0, l.length - 1]];
  while (todo.length) { const [a, b] = todo.pop()!; let worst = 25, at = -1; for (let i = a + 1; i < b; i++) { const d = away(l[i]!, l[a]!, l[b]!); if (d > worst) { worst = d; at = i; } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); } }
  return l.filter((_, i) => keep.has(i)).map((p): LngLat => [+p[0].toFixed(4), +p[1].toFixed(4)]);
}
function away(p: LngLat, a: LngLat, b: LngLat): number { const kx = Math.cos((p[1] * Math.PI) / 180), ax = (a[0] - p[0]) * kx, ay = a[1] - p[1], dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; return meters([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], p); }
