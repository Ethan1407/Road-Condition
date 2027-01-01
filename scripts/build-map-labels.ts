// 產生地圖標示要用的兩份固定座標：底圖上縣市和鄉鎮市區名稱的位置（路牌要避開），和各縣市裡面可以放標籤的點。
// 很少需要重跑：npm run map-labels。底圖圖磚來自 OpenFreeMap（OpenStreetMap 資料，ODbL）。
import fs from "node:fs";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { COUNTIES, COUNTY_CODES, type CountyCode } from "../src/lib/counties.ts";
import { countyAt } from "../src/lib/county-at.ts";
import shapes from "../src/lib/counties.json" with { type: "json" };

const Z = 10, N = 2 ** Z, tile = (lng: number, lat: number) => { const r = (lat * Math.PI) / 180; return [Math.floor(((lng + 180) / 360) * N), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N)] as const; };
const meta = (await (await fetch("https://tiles.openfreemap.org/planet")).json()) as { tiles: string[] };
const jobs: [number, number][] = [], labels = new Map<string, [lng: number, lat: number, letters: number, kind: number, name?: string]>();
for (const [w, s, e, n] of [[119.9, 21.85, 122.05, 25.35], [118.2, 24.35, 118.5, 24.55], [119.3, 23.1, 119.75, 23.85], [119.85, 25.9, 120.55, 26.4]] as const) { const [x0, y0] = tile(w, n), [x1, y1] = tile(e, s); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]); }
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j = jobs.pop(); j; j = jobs.pop()) {
    const [x, y] = j, r = await fetch(meta.tiles[0]!.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y))); if (!r.ok) continue;
    const place = new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))).layers.place;
    for (let i = 0; place && i < place.length; i++) {
      const f = place.feature(i), p = f.properties, name = String(p["name:zh-Hant"] ?? p["name:nonlatin"] ?? p.name ?? ""), g = f.toGeoJSON(x, y, Z).geometry;
      if ((p.class !== "city" && p.class !== "town") || g.type !== "Point" || !countyAt(g.coordinates, 500)) continue;
      // 0 城市；1 縮小時就看得到的鄉鎮市區；2 放大才看得到的
      const at = [+g.coordinates[0]!.toFixed(4), +g.coordinates[1]!.toFixed(4), name.length] as const; labels.set(name + Math.round(g.coordinates[0]! * 20), p.class === "city" ? [...at, 0, name.slice(0, 2)] : [...at, Number(p.rank) <= 9 ? 1 : 2]);
    }
  }
}));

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
