// @mapbox/vector-tile 和 pbf 由 maplibre-gl 一起安裝，沒有另外列在 package.json；升級 maplibre-gl 後若找不到，再單獨安裝
// npm run places：產生地圖搜尋用的地名索引 public/places.json。只在使用者的電腦上跑，要更新地名時才需要。
// 地名來自 OpenFreeMap 圖磚（OpenStreetMap 資料），道路名稱來自 npm run roads 產生的道路資料。搜尋在瀏覽器內進行，不會送出使用者輸入的文字。
import fs from "node:fs";
import path from "node:path";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { ROADS_DIR } from "../src/lib/roads.ts";
import type { LngLat } from "../src/lib/gpx.ts";
import type { PlaceFile, PlaceKind } from "../src/lib/places.ts";
import { inRing } from "./osm-import.ts";

const Z = 14, N = 2 ** Z, BOX = [120.95, 24.55, 122.02, 25.32] as const, OUT = "public/places.json";
const area = (JSON.parse(fs.readFileSync("src/lib/coverage.json", "utf8")) as { coordinates: LngLat[][][] }).coordinates;
const inside = (p: LngLat) => area.some((poly) => inRing(poly[0]!, p) && !poly.slice(1).some((h) => inRing(h, p)));
const col = (x: number) => Math.floor(((x + 180) / 360) * N), row = (y: number) => Math.floor(((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * N);
const lon = (x: number) => (x / N) * 360 - 180, lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;

const DISTRICTS = new Set(("中正 大同 中山 松山 大安 萬華 信義 士林 北投 內湖 南港 文山 板橋 三重 中和 永和 新莊 新店 樹林 鶯歌 三峽 淡水 汐止 瑞芳 土城 蘆洲 五股 泰山 林口 深坑 石碇 坪林 三芝 石門 八里 平溪 雙溪 貢寮 金山 萬里 烏來 " +
  "桃園 中壢 大溪 楊梅 蘆竹 大園 龜山 八德 龍潭 平鎮 新屋 觀音 復興").split(" ").map((d) => `${d}區`));
const POI: Record<string, PlaceKind> = { railway: "station", school: "school", college: "school", hospital: "hospital", park: "park", garden: "park", nature_reserve: "park", attraction: "sight", castle: "sight", museum: "sight", monument: "sight", zoo: "sight", theme_park: "sight", stadium: "sport", sports_centre: "sport", swimming_pool: "sport", golf: "sport", town_hall: "office", library: "office", police: "office", fire_station: "office", place_of_worship: "temple", campsite: "sight", ferry_terminal: "station", harbor: "sight", cinema: "sight" };
const SHOP = /^(mall|department_store|marketplace|supermarket_mall)$/;
function kindOf(layer: string, p: Record<string, unknown>): PlaceKind | null {
  const c = String(p.class ?? ""), s = String(p.subclass ?? "");
  if (layer === "place") return DISTRICTS.has(String(p.name)) ? "district" : /^(town|city)$/.test(c) ? "area" : /^(suburb|quarter|neighbourhood|village|hamlet|island)$/.test(c) ? "area" : null;
  if (layer === "mountain_peak") return "peak"; if (layer === "park") return "park"; if (layer === "aerodrome_label") return "station"; if (layer === "water_name") return /^(river|lake)$/.test(c) ? "water" : null;
  if (SHOP.test(s)) return "shop"; if (c === "bus") return s === "bus_station" ? "station" : null;
  if (c === "hospital" && s !== "hospital") return null; if (c === "railway" && s === "subway_entrance") return null;
  return POI[c] ?? null;
}
/** 圖磚裡沒有、寫法不同或被歸到其他類別的常用地名。座標取自同一份圖磚的相鄰地物 */
const EXTRA: [string, PlaceKind, number, number][] = [
  ["烏來區", "district", 121.5513, 24.864], ["烏來老街", "sight", 121.5503, 24.8633], ["淡水老街", "sight", 121.4443, 25.1689], ["大溪老街", "sight", 121.2874, 24.8853], ["西門紅樓", "sight", 121.5063, 25.0421],
  ["總統府", "office", 121.512, 25.04], ["臺北市立動物園", "sight", 121.5829, 24.9998], ["擎天崗", "sight", 121.5739, 25.1669], ["關渡", "area", 121.464, 25.1174], ["臺北流行音樂中心", "sight", 121.5985, 25.0515],
  ["華山1914文化創意產業園區", "sight", 121.5292, 25.0446], ["松山文創園區", "sight", 121.5608, 25.0437], ["八里左岸公園", "park", 121.4282, 25.1619], ["三貂角燈塔", "sight", 122.0016, 25.0074], ["福隆海水浴場", "sight", 121.9476, 25.019],
  ["國立臺灣大學", "school", 121.5385, 25.0168], ["新北市政府", "office", 121.4654, 25.0123], ["桃園市政府", "office", 121.3007, 24.9928], ["社子島", "area", 121.4664, 25.1089], ["圓山大飯店", "sight", 121.5262, 25.0788],
  ["士林官邸公園", "park", 121.5309, 25.0927], ["臺北港", "sight", 121.3905, 25.1508], ["林口三井 MITSUI OUTLET PARK", "shop", 121.3663, 25.0699],
];
type Raw = { name: string; kind: PlaceKind; at: LngLat };
const near = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 100_900, (a[1] - b[1]) * 110_770);
/** 同名又相鄰的合併成一個 */
function dedupe(list: Raw[], metres: number): Raw[] { const by = new Map<string, Raw[]>(); for (const r of list) { const k = `${r.name}|${r.kind}`, g = by.get(k) ?? []; if (!g.some((x) => near(x.at, r.at) < metres)) g.push(r); by.set(k, g); } return [...by.values()].flat(); }

const tiles: [number, number][] = [];
for (let x = col(BOX[0]); x <= col(BOX[2]); x++) for (let y = row(BOX[3]); y <= row(BOX[1]); y++) if ([0, 0.5, 1].some((a) => [0, 0.5, 1].some((b) => inside([lon(x + a), lat(y + b)])))) tiles.push([x, y]);
const tpl = ((await (await fetch("https://tiles.openfreemap.org/planet")).json()) as { tiles: string[] }).tiles[0]!, found: Raw[] = [];
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < tiles.length) {
    const [x, y] = tiles[next++]!, r = await fetch(tpl.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`圖磚 ${x}/${y} 回應 ${r.status}`); // 少一塊就不寫入，避免地名無聲變少
    const t = new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())));
    for (const layer of ["place", "poi", "mountain_peak", "park", "aerodrome_label", "water_name"]) {
      const l = t.layers[layer]; if (!l) continue;
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i), name = String(f.properties.name ?? "").trim(), kind = name && name.length <= 40 ? kindOf(layer, f.properties) : null; if (!kind) continue;
        const g = f.toGeoJSON(x, y, Z).geometry; if (g.type === "GeometryCollection") continue;
        const flat = g.coordinates.flat(4) as number[], at: LngLat = [flat[0]!, flat[1]!]; if (inside(at)) found.push({ name, kind, at });
      }
    }
  }
}));

// 道路：同名又接近的路段算同一條，取中間那段的位置。巷弄太多，不收
const roads = new Map<string, LngLat[]>(), seen = new Set<number>();
for (const f of fs.readdirSync(ROADS_DIR)) if (/^\d+_\d+\.json$/.test(f)) for (const [id, name, , line] of JSON.parse(fs.readFileSync(path.join(ROADS_DIR, f), "utf8")) as [number, string, 0 | 1, LngLat[]][]) {
  if (seen.has(id) || !name || /[巷弄衖]|匝道|^\d+$/.test(name)) continue; seen.add(id);
  const at = line[Math.floor(line.length / 2)]!; if (inside(at)) roads.set(name, [...(roads.get(name) ?? []), at]);
}
for (const [name, pts] of roads) {
  const left = [...pts];
  while (left.length) {
    const group = [left.pop()!];
    for (let i = 0; i < group.length; i++) for (let j = left.length - 1; j >= 0; j--) if (near(group[i]!, left[j]!) < 800) group.push(...left.splice(j, 1));
    const c: LngLat = [group.reduce((s, p) => s + p[0], 0) / group.length, group.reduce((s, p) => s + p[1], 0) / group.length];
    found.push({ name, kind: "road", at: group.reduce((a, b) => (near(a, c) < near(b, c) ? a : b)) });
  }
}
for (const [name, kind, x, y] of EXTRA) if (inside([x, y])) found.push({ name, kind, at: [x, y] });
const list = [...dedupe(found.filter((r) => r.kind === "district"), 1e6), ...dedupe(found.filter((r) => r.kind !== "district" && r.kind !== "water"), 600), ...dedupe(found.filter((r) => r.kind === "water"), 15_000)], districts = list.filter((r) => r.kind === "district");
const missing = [...DISTRICTS].filter((d) => !districts.some((x) => x.name === d)); if (missing.length) console.log("圖磚沒有的行政區：", missing.join("、"));
if (districts.length < 45 || list.length < 10_000) throw new Error(`地名太少（${districts.length} 區、${list.length} 筆），沒有寫入`);
const names = districts.map((d) => d.name), kinds = [...new Set(list.map((r) => r.kind))];
const file: PlaceFile = { kinds, districts: names, places: list.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant") || a.at[0] - b.at[0]).map((r) => [r.name, kinds.indexOf(r.kind), +r.at[0].toFixed(4), +r.at[1].toFixed(4), names.indexOf(districts.reduce((a, b) => (near(a.at, r.at) <= near(b.at, r.at) ? a : b)).name)]) };
fs.writeFileSync(OUT, JSON.stringify(file));
console.log(`地名索引：${list.length} 筆（道路 ${list.filter((r) => r.kind === "road").length}），${Math.round(fs.statSync(OUT).size / 1024)} KB`);
