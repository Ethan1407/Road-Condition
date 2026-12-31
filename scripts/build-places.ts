// @mapbox/vector-tile 和 pbf 由 maplibre-gl 一起安裝，沒有另外列在 package.json；升級 maplibre-gl 後若找不到，再單獨安裝
// npm run places -- <towns-10t.json>：產生地圖搜尋用的地名索引 public/places/*.json。只在使用者的電腦上跑，要更新地名時才需要。
// top.json 是全台的鄉鎮市區、大地名、車站、景點和山；其他檔案依區域分開，放那一區的全部地名，需要時才下載。
// 地名和道路名稱來自 OpenFreeMap 圖磚（OpenStreetMap 資料）；雙北桃園的道路改用 npm run roads 的資料，較完整。
// 鄉鎮市區界線：npm pack taiwan-atlas 裡的 towns-10t.json（MIT，內政部國土測繪中心資料）。搜尋在瀏覽器內進行，不會送出使用者輸入的文字。
import fs from "node:fs";
import path from "node:path";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { ROADS_DIR } from "../src/lib/roads.ts";
import type { LngLat } from "../src/lib/gpx.ts";
import { countyCode, COUNTIES, regionOf, REGION_NAMES, type CountyCode, type Region } from "../src/lib/counties.ts";
import type { PlaceFile, PlaceKind } from "../src/lib/places.ts";
import { inRing } from "./osm-import.ts";

const Z = 14, N = 2 ** Z, OUT = "public/places", TILES = ".cache/ofm14", townFile = process.argv[2]; if (!townFile) { console.error("請給 towns-10t.json 的路徑"); process.exit(1); }
type Town = { name: string; county: CountyCode; rings: LngLat[][]; box: [number, number, number, number]; at: LngLat };
const topo = JSON.parse(fs.readFileSync(townFile, "utf8")) as { transform: { scale: LngLat; translate: LngLat }; arcs: LngLat[][]; objects: { towns: { geometries: { type: string; arcs: number[][] | number[][][]; properties: { COUNTYNAME: string; TOWNNAME: string } }[] } } };
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]): LngLat => { x += dx; y += dy; return [x * topo.transform.scale[0] + topo.transform.translate[0], y * topo.transform.scale[1] + topo.transform.translate[1]]; }); });
const size = (l: LngLat[]) => Math.abs(l.reduce((n, p, i) => { const q = l[(i + 1) % l.length]!; return n + p[0] * q[1] - q[0] * p[1]; }, 0));
const towns: Town[] = topo.objects.towns.geometries.map((g) => {
  const rings = (g.type === "Polygon" ? (g.arcs as number[][]) : (g.arcs as number[][][]).flat()).map((ids) => ids.flatMap((i) => (i < 0 ? [...arcs[~i]!].reverse() : arcs[i]!))), big = rings.reduce((a, b) => (size(b) > size(a) ? b : a)), xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  return { name: `${g.properties.COUNTYNAME}${g.properties.TOWNNAME}`.replaceAll("台", "臺"), county: countyCode(g.properties.COUNTYNAME)!, rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], at: [big.reduce((n, p) => n + p[0], 0) / big.length, big.reduce((n, p) => n + p[1], 0) / big.length] };
});
if (towns.length !== 368 || towns.some((t) => !t.county)) throw new Error("鄉鎮市區資料不完整");
const PAD = 0.004;
/** 所在的鄉鎮市區；海岸邊的點取最近、相距不到約 400 公尺的 */
function townAt(p: LngLat): Town | null {
  const near = towns.filter((t) => p[0] > t.box[0] - PAD && p[0] < t.box[2] + PAD && p[1] > t.box[1] - PAD && p[1] < t.box[3] + PAD), hit = near.find((t) => t.rings.filter((r) => inRing(r, p)).length % 2 === 1); if (hit) return hit;
  let best: Town | null = null, d = PAD; for (const t of near) for (const r of t.rings) for (const q of r) { const m = Math.hypot(q[0] - p[0], q[1] - p[1]); if (m < d) { d = m; best = t; } }
  return best;
}
const inside = (p: LngLat) => !!townAt(p), DETAILED: CountyCode[] = ["taipei", "new_taipei", "taoyuan"];
const col = (x: number) => Math.floor(((x + 180) / 360) * N), row = (y: number) => Math.floor(((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * N);
const lon = (x: number) => (x / N) * 360 - 180, lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;

const POI: Record<string, PlaceKind> = { railway: "station", school: "school", college: "school", hospital: "hospital", park: "park", garden: "park", nature_reserve: "park", attraction: "sight", castle: "sight", museum: "sight", monument: "sight", zoo: "sight", theme_park: "sight", stadium: "sport", sports_centre: "sport", swimming_pool: "sport", golf: "sport", town_hall: "office", library: "office", police: "office", fire_station: "office", place_of_worship: "temple", campsite: "sight", ferry_terminal: "station", harbor: "sight", cinema: "sight" };
const SHOP = /^(mall|department_store|marketplace|supermarket_mall)$/;
function kindOf(layer: string, p: Record<string, unknown>): PlaceKind | null {
  const c = String(p.class ?? ""), s = String(p.subclass ?? "");
  if (layer === "place") return /^.{1,4}[區鄉鎮市]$/.test(String(p.name)) && !/^(suburb|quarter|neighbourhood)$/.test(c) ? null : /^(town|city)$/.test(c) ? "area" : /^(suburb|quarter|neighbourhood|village|hamlet|island)$/.test(c) ? "area" : null;
  if (layer === "mountain_peak") return "peak"; if (layer === "park") return "park"; if (layer === "aerodrome_label") return "station"; if (layer === "water_name") return /^(river|lake)$/.test(c) ? "water" : null;
  if (SHOP.test(s)) return "shop"; if (c === "bus") return s === "bus_station" ? "station" : null;
  if (c === "hospital" && s !== "hospital") return null; if (c === "railway" && s === "subway_entrance") return null;
  return POI[c] ?? null;
}
/** 圖磚裡沒有、寫法不同或被歸到其他類別的常用地名。座標取自同一份圖磚的相鄰地物 */
const EXTRA: [string, PlaceKind, number, number][] = [
  ["烏來老街", "sight", 121.5503, 24.8633], ["淡水老街", "sight", 121.4443, 25.1689], ["大溪老街", "sight", 121.2874, 24.8853], ["西門紅樓", "sight", 121.5063, 25.0421],
  ["總統府", "office", 121.512, 25.04], ["臺北市立動物園", "sight", 121.5829, 24.9998], ["擎天崗", "sight", 121.5739, 25.1669], ["關渡", "area", 121.464, 25.1174], ["臺北流行音樂中心", "sight", 121.5985, 25.0515],
  ["華山1914文化創意產業園區", "sight", 121.5292, 25.0446], ["松山文創園區", "sight", 121.5608, 25.0437], ["八里左岸公園", "park", 121.4282, 25.1619], ["三貂角燈塔", "sight", 122.0016, 25.0074], ["福隆海水浴場", "sight", 121.9476, 25.019],
  ["國立臺灣大學", "school", 121.5385, 25.0168], ["新北市政府", "office", 121.4654, 25.0123], ["桃園市政府", "office", 121.3007, 24.9928], ["社子島", "area", 121.4664, 25.1089], ["圓山大飯店", "sight", 121.5262, 25.0788],
  ["士林官邸公園", "park", 121.5309, 25.0927], ["臺北港", "sight", 121.3905, 25.1508], ["林口三井 MITSUI OUTLET PARK", "shop", 121.3663, 25.0699],
];
type Raw = { name: string; kind: PlaceKind; at: LngLat; big?: boolean };
const near = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 100_900, (a[1] - b[1]) * 110_770);
/** 同名又相鄰的合併成一個 */
function dedupe(list: Raw[], metres: number): Raw[] { const by = new Map<string, Raw[]>(); for (const r of list) { const k = `${r.name}|${r.kind}`, g = by.get(k) ?? []; if (!g.some((x) => near(x.at, r.at) < metres)) g.push(r); by.set(k, g); } return [...by.values()].flat(); }

const tiles = [...new Set(towns.flatMap((t) => { const o: string[] = []; for (let x = col(t.box[0]); x <= col(t.box[2]); x++) for (let y = row(t.box[3]); y <= row(t.box[1]); y++) o.push(`${x}_${y}`); return o; }))].map((k) => k.split("_").map(Number) as [number, number]).filter(([x, y]) => [0, 0.5, 1].some((a) => [0, 0.5, 1].some((b) => inside([lon(x + a), lat(y + b)]))));
console.log(`圖磚 ${tiles.length} 塊`); fs.mkdirSync(TILES, { recursive: true });
const roads = new Map<string, LngLat[]>(), addRoad = (name: string, at: LngLat) => { if (!/[巷弄衖]|匝道|^\d+$|交流道/.test(name)) roads.set(name, [...(roads.get(name) ?? []), at]); };
const tpl = ((await (await fetch("https://tiles.openfreemap.org/planet")).json()) as { tiles: string[] }).tiles[0]!, found: Raw[] = [];
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < tiles.length) {
    const [x, y] = tiles[next++]!, file = `${TILES}/${x}_${y}.pbf`;
    if (!fs.existsSync(file)) for (let n = 0; ; n++) try {
      const r = await fetch(tpl.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`圖磚 ${x}/${y} 回應 ${r.status}`); fs.writeFileSync(file, new Uint8Array(await r.arrayBuffer())); break;
    } catch (e) { if (n > 2) throw e; await new Promise((k) => setTimeout(k, 2000)); } // 少一塊就不寫入，避免地名無聲變少
    const t = new VectorTile(new PbfReader(new Uint8Array(fs.readFileSync(file))));
    for (const layer of ["place", "poi", "mountain_peak", "park", "aerodrome_label", "water_name"]) {
      const l = t.layers[layer]; if (!l) continue;
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i), name = String(f.properties.name ?? "").trim(), kind = name && name.length <= 40 ? kindOf(layer, f.properties) : null; if (!kind) continue;
        const g = f.toGeoJSON(x, y, Z).geometry; if (g.type === "GeometryCollection") continue;
        const flat = g.coordinates.flat(4) as number[], at: LngLat = [flat[0]!, flat[1]!]; if (inside(at)) found.push({ name, kind, at, ...(layer === "place" && /^(town|city)$/.test(String(f.properties.class)) ? { big: true } : {}) });
      }
    }
    const named = t.layers.transportation_name; if (named) for (let i = 0; i < named.length; i++) {
      const f = named.feature(i), name = String(f.properties.name ?? "").trim(), g = f.toGeoJSON(x, y, Z).geometry; if (!name || name.length > 30 || (g.type !== "LineString" && g.type !== "MultiLineString")) continue;
      const line = (g.type === "LineString" ? g.coordinates : g.coordinates[0]!) as LngLat[], at = line[Math.floor(line.length / 2)]!, town = townAt(at); if (town && !DETAILED.includes(town.county)) addRoad(name, at);
    }
  }
}));

// 道路：同名又接近的路段算同一條，取中間那段的位置。巷弄太多，不收
const seen = new Set<number>();
for (const f of fs.readdirSync(ROADS_DIR)) if (/^\d+_\d+\.json$/.test(f)) for (const [id, name, , line] of JSON.parse(fs.readFileSync(path.join(ROADS_DIR, f), "utf8")) as [number, string, 0 | 1, LngLat[]][]) {
  if (seen.has(id) || !name) continue; seen.add(id);
  const at = line[Math.floor(line.length / 2)]!, town = townAt(at); if (town && DETAILED.includes(town.county)) addRoad(name, at);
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
for (const t of towns) found.push({ name: t.name.slice(3), kind: "district", at: t.at });
const list = [...found.filter((r) => r.kind === "district"), ...dedupe(found.filter((r) => r.kind !== "district" && r.kind !== "water"), 600), ...dedupe(found.filter((r) => r.kind === "water"), 15_000)].map((r) => ({ ...r, town: townAt(r.at) ?? towns.reduce((a, b) => (near(a.at, r.at) <= near(b.at, r.at) ? a : b)) }));
if (list.length < 40_000) throw new Error(`地名太少（${list.length} 筆），沒有寫入`);
/** 沒選縣市時用的全台檔只放大家常找的 */
const TOP: PlaceKind[] = ["district", "station", "sight", "peak"];
function write(name: Region | "top", rows: typeof list) {
  const used = [...new Set(rows.map((r) => r.town.name))].sort(), kinds = [...new Set(rows.map((r) => r.kind))];
  const file: PlaceFile = { kinds, districts: used, places: rows.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant") || a.at[0] - b.at[0]).map((r) => [r.name, kinds.indexOf(r.kind), +r.at[0].toFixed(4), +r.at[1].toFixed(4), used.indexOf(r.town.name)]) };
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(file)); console.log(name, `${rows.length} 筆，${Math.round(fs.statSync(`${OUT}/${name}.json`).size / 1024)} KB`);
}
write("top", list.filter((r) => TOP.includes(r.kind) || r.big));
for (const g of REGION_NAMES) write(g, list.filter((r) => regionOf(r.town.county) === g));
console.log(`縣市 ${new Set(list.map((r) => COUNTIES[r.town.county])).size} 個`);
