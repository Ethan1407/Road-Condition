// npm run places -- <towns-10t.json>：產生地圖搜尋用的地名索引 public/places/*.json。只在使用者的電腦上跑，要更新地名時才需要。
// top.json 是全台的鄉鎮市區、大地名、車站、景點和山；其他檔案依區域分開，放那一區的全部地名，需要時才下載。
// 地名和道路名稱來自 OpenStreetMap（ODbL），先用 npm run overture 下載。不從底圖服務批次抓圖磚，那違反對方的條款。
// 鄉鎮市區界線：npm pack taiwan-atlas 裡的 towns-10t.json（MIT，內政部國土測繪中心資料）。搜尋在瀏覽器內進行，不會送出使用者輸入的文字。
import fs from "node:fs";
import type { LngLat } from "../src/lib/gpx.ts";
import { countyCode, COUNTIES, regionOf, REGION_NAMES, type CountyCode, type Region } from "../src/lib/counties.ts";
import type { PlaceFile, PlaceKind } from "../src/lib/places.ts";
import { inRing } from "./osm-import.ts";
import { rows as read } from "./overture.ts";

const OUT = "public/places", townFile = process.argv[2]; if (!townFile) { console.error("請給 towns-10t.json 的路徑"); process.exit(1); }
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
const inside = (p: LngLat) => !!townAt(p);

type Row = { id: string; subtype: string; class: string | null; names: { primary: string; common: Record<string, string> | null }; geometry: { coordinates: unknown }; source_tags?: Record<string, string> | null };
const EDU: Record<string, PlaceKind> = { school: "school", college: "school", university: "school" };
const BUILT: Record<string, PlaceKind> = { train_station: "station", hospital: "hospital", museum: "sight", monument: "sight", library: "office", fire_station: "office", police_station: "office", post_office: "office", civic: "office", government: "office", public: "office", stadium: "sport", sports_centre: "sport", sports_hall: "sport", church: "temple", temple: "temple", chapel: "temple", mosque: "temple", shrine: "temple", monastery: "temple", cathedral: "temple", religious: "temple", supermarket: "shop", retail: "shop", college: "school", university: "school", school: "school" };
/** 每種資料裡要收哪些、算哪一類 */
function kindOf(file: string, r: Row): PlaceKind | null {
  const c = r.class ?? "", s = r.subtype, n = r.names.primary, t = r.source_tags ?? {};
  if (file === "division") return /^(region|country|county)$/.test(s) || /^.{1,4}[區鄉鎮市]$/.test(n) && s === "locality" ? null : "area";
  if (file === "land") return c === "peak" || c === "volcano" ? "peak" : /^(beach|cave_entrance|cliff|valley|saddle|hill|peninsula)$/.test(c) ? "sight" : /^(island|islet|archipelago)$/.test(c) ? "area" : null;
  if (file === "water") return /^(waterfall|hot_spring|cape|bay)$/.test(c) ? "sight" : /^(river|lake|reservoir|lagoon|pond|basin|water)$/.test(c) ? "water" : null;
  if (file === "infrastructure") return /^(railway_station|subway_station|railway_halt|bus_station|ferry_terminal|airport|international_airport|regional_airport|domestic_airport|municipal_airport)$/.test(c) ? "station" : /^(viewpoint|camp_site|lighthouse|dam|pier)$/.test(c) ? "sight" : c === "bridge" && /橋$/.test(n) ? "road" : null;
  if (file === "land_use") {
    if (t.tourism && /^(attraction|museum|zoo|theme_park|gallery)$/.test(t.tourism)) return "sight"; if (s === "park" || /^(garden|nature_reserve|national_park|recreation_ground)$/.test(c)) return "park"; if (s === "education") return EDU[c] ?? null; if (c === "hospital") return "hospital"; if (s === "religious") return "temple";
    if (/^(theme_park|zoo|camp_site|water_park|marina|plaza)$/.test(c)) return "sight"; if (/^(stadium|golf_course|track|pitch)$/.test(c)) return /^(pitch|track)$/.test(c) && !/場|館|公園/.test(n) ? null : "sport"; if (c === "retail") return "shop"; return s === "protected" ? "park" : null;
  }
  if (s === "education" && !/(校|國小|國中|高中|高職|高工|高商|大學|學院|幼兒園|幼稚園|圖書館)/.test(n)) return null; // 校園裡的單棟教室
  return BUILT[c] ?? (/(夜市|市場|商場|百貨|購物中心|廣場)$/.test(n) ? "shop" : /(博物館|美術館|紀念館|文化館|故居|園區|老街|遊客中心|觀景台|文創|古厝)/.test(n) ? "sight" : /(宮|廟|寺|殿|祠|教會|教堂|庵|堂)$/.test(n) ? "temple" : /(區公所|鄉公所|鎮公所|市公所|市政府|縣政府|派出所|分局|圖書館|消防局|分隊)/.test(n) ? "office" : /(國小|國中|高中|高級中學|大學|國民小學|國民中學|學院)$/.test(n) ? "school" : /(體育館|運動中心|游泳池|棒球場|田徑場)/.test(n) ? "sport" : /(醫院)$/.test(n) ? "hospital" : /車站$/.test(n) ? "station" : null);
}
/** 地點資料是商家自己填的，雜訊多：只收名稱結尾明確、可信度高的公共地點 */
function placeKind(n: string): PlaceKind | null {
  if (n.length > 16 || /[\s|｜/,，、。（(:：\-－~～!！?？]/.test(n)) return null;
  return /.(宮|廟|寺|福德祠|清真寺|教會|教堂|聖堂)$/.test(n) ? "temple" : /(派出所|分駐所|警察局|分局|消防分隊|消防局|區公所|鄉公所|鎮公所|市公所|地政事務所|戶政事務所|監理站|圖書館|活動中心)$/.test(n) ? "office" : /.(夜市|公有市場|公有零售市場|黃昏市場|第[一二三四五]市場|購物中心)$/.test(n) ? "shop"
    : /.(博物館|美術館|紀念館|文物館|文化館|故事館|老街|遊客中心|旅客服務中心|觀景台|觀景臺|瀑布|文化園區|文創園區|文化創意產業園區|古道|燈塔|森林遊樂區|舊址|遺址|故居|古厝)$/.test(n) ? "sight" : /.(運動中心|游泳池|棒球場|網球場|籃球場|體育館|體育場|田徑場|運動公園)$/.test(n) ? "sport" : /(轉運站|火車站)$/.test(n) ? "station" : /..(綜合醫院|總醫院|紀念醫院|聯合醫院|醫院)$/.test(n) && !/(動物|寵物|獸醫)/.test(n) ? "hospital" : /..(國小|國中|高中|國民小學|國民中學|高級中學|大學)$/.test(n) ? "school" : null;
}
/** 中間的點；線取中段，面取外框中心 */
function spot(c: unknown): LngLat { if (typeof (c as number[])[0] === "number") return c as LngLat; let l = c as unknown[]; while (typeof (l[0] as unknown[])[0] !== "number") l = l[0] as unknown[]; const p = l as LngLat[]; if (p[0]![0] !== p.at(-1)![0] || p[0]![1] !== p.at(-1)![1]) return p[Math.floor(p.length / 2)]!; const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
/** 資料裡沒有、寫法不同或被歸到其他類別的常用地名 */
const EXTRA: [string, PlaceKind, number, number][] = [
  ["烏來老街", "sight", 121.5503, 24.8633], ["淡水老街", "sight", 121.4443, 25.1689], ["大溪老街", "sight", 121.2874, 24.8853], ["西門紅樓", "sight", 121.5063, 25.0421],
  ["總統府", "office", 121.512, 25.04], ["臺北市立動物園", "sight", 121.5829, 24.9998], ["擎天崗", "sight", 121.5739, 25.1669], ["關渡", "area", 121.464, 25.1174], ["臺北流行音樂中心", "sight", 121.5985, 25.0515],
  ["華山1914文化創意產業園區", "sight", 121.5292, 25.0446], ["松山文創園區", "sight", 121.5608, 25.0437], ["八里左岸公園", "park", 121.4282, 25.1619], ["三貂角燈塔", "sight", 122.0016, 25.0074], ["福隆海水浴場", "sight", 121.9476, 25.019],
  ["國立臺灣大學", "school", 121.5385, 25.0168], ["新北市政府", "office", 121.4654, 25.0123], ["桃園市政府", "office", 121.3007, 24.9928], ["社子島", "area", 121.4664, 25.1089], ["圓山大飯店", "sight", 121.5262, 25.0788],
  ["士林官邸公園", "park", 121.5309, 25.0927], ["臺北港", "sight", 121.3905, 25.1508], ["關渡宮", "temple", 121.4651, 25.1179], ["深澳象鼻岩", "sight", 121.8246, 25.1357], ["象鼻岩", "sight", 121.8246, 25.1357], ["舊草嶺隧道", "sight", 121.9551, 24.9834], ["鵝鑾鼻燈塔", "sight", 120.8527, 21.9022], ["莒光樓", "sight", 118.319, 24.425], ["赤科山", "sight", 121.312, 23.3316], ["三軍總醫院", "hospital", 121.5899, 25.0715],
  ["花蓮機場", "station", 121.614, 24.0257], ["臺東機場", "station", 121.107, 22.7563], ["馬公機場", "station", 119.6294, 23.5607], ["小港機場", "station", 120.3392, 22.573], ["恆春機場", "station", 120.7296, 22.0447], ["臺南運河", "water", 120.1909, 22.9949],
  ["林口三井 MITSUI OUTLET PARK", "shop", 121.3663, 25.0699],
];
type Raw = { name: string; kind: PlaceKind; at: LngLat; big?: boolean };
const near = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 100_900, (a[1] - b[1]) * 110_770);
/** 同名又相鄰的合併成一個 */
function dedupe(list: Raw[], metres: number): Raw[] { const by = new Map<string, Raw[]>(); for (const r of list) { const k = `${r.name}|${r.kind}`, g = by.get(k) ?? []; if (!g.some((x) => near(x.at, r.at) < metres)) g.push(r); by.set(k, g); } return [...by.values()].flat(); }

const roads = new Map<string, LngLat[]>(), found: Raw[] = [], nameOf = (r: Row) => (r.names?.common?.["zh-Hant"] ?? r.names?.primary ?? "").trim();
for (const file of ["division", "land", "water", "infrastructure", "land_use", "building"]) for (const r of read<Row>(file)) {
  const name = nameOf(r), kind = name && name.length <= 40 && /\p{L}/u.test(name) ? kindOf(file, r) : null; if (!kind) continue; const at = spot(r.geometry.coordinates); if (inside(at)) found.push({ name, kind, at, ...(file === "division" && r.class === "town" ? { big: true } : {}) });
}
// 道路：同名又接近的路段算同一條，取中間那段的位置。巷弄太多，不收
for (const r of read<Row & { geometry: { coordinates: LngLat[] } }>("segment")) { if (!r.names?.primary || r.class === "motorway") continue; const name = nameOf(r), at = spot(r.geometry.coordinates); if (name.length <= 30 && !/[巷弄衖]|匝道|^\d+$|交流道/.test(name) && inside(at)) roads.set(name, [...(roads.get(name) ?? []), at]); }
for (const [name, pts] of roads) {
  const left = [...pts];
  while (left.length) {
    const group = [left.pop()!];
    for (let i = 0; i < group.length; i++) for (let j = left.length - 1; j >= 0; j--) if (near(group[i]!, left[j]!) < 800) group.push(...left.splice(j, 1));
    const c: LngLat = [group.reduce((s, p) => s + p[0], 0) / group.length, group.reduce((s, p) => s + p[1], 0) / group.length];
    found.push({ name, kind: "road", at: group.reduce((a, b) => (near(a, c) < near(b, c) ? a : b)) });
  }
}
// 上面都沒有的，才用地點資料補
{
  const have = new Map<string, LngLat[]>(), key = (n: string) => n.replaceAll("台", "臺"), put = (n: string, at: LngLat) => { const k = key(n); have.set(k, [...(have.get(k) ?? []), at]); }; for (const r of found) put(r.name, r.at);
  const rows = [...read<Row & { confidence: number; operating_status: string | null }>("place")].filter((r) => r.confidence >= 0.75 && !/closed/.test(r.operating_status ?? "")).sort((a, b) => b.confidence - a.confidence || (a.id < b.id ? -1 : 1));
  for (const r of rows) { const name = nameOf(r), kind = placeKind(name), at = r.geometry.coordinates as LngLat; if (!kind || have.get(key(name))?.some((p) => near(p, at) < 1500) || !inside(at)) continue; put(name, at); found.push({ name, kind, at }); }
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
