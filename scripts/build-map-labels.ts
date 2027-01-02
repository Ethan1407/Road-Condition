// 產生地圖標示要用的兩份固定座標：底圖上縣市和鄉鎮市區名稱的位置（路牌要避開），和各縣市裡面可以放標籤的點。
// 很少需要重跑：npm run map-labels。地名位置來自 OpenStreetMap（ODbL），先用 npm run overture division 下載。
import fs from "node:fs";
import { COUNTIES, COUNTY_CODES, type CountyCode } from "../src/lib/counties.ts";
import { countyAt } from "../src/lib/county-at.ts";
import { rows } from "./overture.ts";
import shapes from "../src/lib/counties.json" with { type: "json" };

type Row = { subtype: string; class: string | null; names: { primary: string }; geometry: { coordinates: [number, number] } };
const labels = new Map<string, [lng: number, lat: number, letters: number, kind: number, name?: string]>();
for (const r of rows<Row>("division")) {
  // 底圖的「桃園市」標在桃園區
  const name = r.names.primary === "桃園區" ? "桃園市" : r.names.primary, [x, y] = r.geometry.coordinates, city = r.class === "city" || r.names.primary === "桃園區"; if (r.subtype === "region" || (!city && r.class !== "town") || !/^\p{Script=Han}+$/u.test(name) || !countyAt([x, y], 500)) continue;
  // 0 城市；1 縮小時就看得到的（縣轄市）；2 放大才看得到的
  const at = [+x.toFixed(4), +y.toFixed(4), name.length] as const; labels.set(name + Math.round(x * 20), city ? [...at, 0, name.slice(0, 2)] : [...at, name.endsWith("市") ? 1 : 2]);
}
if (labels.size < 200) throw new Error(`地名太少（${labels.size} 個），沒有寫入`);

/** 離界線最遠的先選，之後每一點都要離已選的夠遠。最後依離主要城市的遠近排，標籤才會優先放在大家認得的位置 */
function spots(code: CountyCode): [number, number][] {
  const rings = (shapes as unknown as Record<string, [number, number][][]>)[code]!, edge = rings.flat(), big = rings.reduce((a, b) => (b.length > a.length ? b : a)), xs = big.map((p) => p[0]), ys = big.map((p) => p[1]);
  const w = Math.min(...xs), e = Math.max(...xs), s = Math.min(...ys), n = Math.max(...ys), step = Math.max(e - w, n - s) / 24, all: { p: [number, number]; d: number }[] = [];
  for (let x = w; x <= e; x += step) for (let y = s; y <= n; y += step) if (countyAt([x, y]) === code) all.push({ p: [+x.toFixed(3), +y.toFixed(3)], d: Math.min(...edge.map((q) => Math.hypot((q[0] - x) * 0.91, q[1] - y))) });
  const out: [number, number][] = []; all.sort((a, b) => b.d - a.d);
  for (const { p } of all) if (out.length < 10 && out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > step * 3.2)) out.push(p);
  const home = [...labels.entries()].filter(([k]) => k.startsWith(COUNTIES[code].slice(0, 2))).sort((a, b) => a[1][3] - b[1][3])[0]?.[1] ?? out[0]!, far = (p: [number, number]) => Math.hypot(p[0] - home[0], p[1] - home[1]);
  return out.sort((a, b) => far(a) - far(b));
}
fs.writeFileSync("src/lib/map-labels.json", JSON.stringify({ names: [...labels.values()].sort((a, b) => a[3] - b[3] || a[0] - b[0]), spots: Object.fromEntries(COUNTY_CODES.map((c) => [c, spots(c)])) }) + "\n");
console.log(`底圖地名 ${labels.size} 個`);
