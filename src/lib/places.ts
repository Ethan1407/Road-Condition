// 地圖的地名搜尋。索引是靜態檔，搜尋都在瀏覽器內做。
export type PlaceKind = "district" | "area" | "station" | "road" | "sight" | "park" | "school" | "hospital" | "sport" | "office" | "shop" | "temple" | "peak" | "water";
export const PLACE_KIND: Record<PlaceKind, string> = { district: "行政區", area: "地區", station: "車站", road: "道路", sight: "景點", park: "公園", school: "學校", hospital: "醫院", sport: "運動場館", office: "公共設施", shop: "商場", temple: "寺廟教堂", peak: "山", water: "河湖" };
export const PLACE_ZOOM: Partial<Record<PlaceKind, number>> = { district: 13, area: 14.5, road: 14.5, peak: 14, water: 14, park: 15 };
export type PlaceFile = { kinds: PlaceKind[]; /** 縣市加鄉鎮市區，例如「南投縣仁愛鄉」 */ districts: string[]; /** 名稱、種類、經緯度、所在的鄉鎮市區 */ places: [name: string, kind: number, lng: number, lat: number, district: number][] };
export type Place = { name: string; kind: PlaceKind; at: [number, number]; district: string };
export type PlaceIndex = { place: Place; key: string }[];

const ORDER: PlaceKind[] = ["district", "station", "sight", "park", "road", "area", "shop", "sport", "school", "hospital", "office", "peak", "water", "temple"];
/** 台／臺、全形半形、大小寫、空白都當成一樣 */
export const placeKey = (s: string) => s.normalize("NFKC").toLowerCase().replaceAll("台", "臺").replace(/[\s,，、.．·・()（）-]/g, "");
export const indexPlaces = (f: PlaceFile): PlaceIndex => f.places.map(([name, k, x, y, d]) => ({ place: { name, kind: f.kinds[k]!, at: [x, y], district: f.districts[d]! }, key: placeKey(name) }));

/** 口語簡稱換成索引裡的寫法 */
const ALIAS: Record<string, string> = { 桃園機場: "桃園機場第一航廈", 故宮: "國立故宮博物院", 臺灣大學: "國立臺灣大學", 臺大: "國立臺灣大學", 圓山飯店: "圓山大飯店", 士林官邸: "士林官邸公園", 華山文創園區: "華山1914文化創意產業園區", 臺北動物園: "臺北市立動物園", 木柵動物園: "臺北市立動物園", 八里左岸: "八里左岸公園", 大都會公園: "新北大都會公園", 臺北火車站: "臺北車站", 桃園火車站: "桃園車站", 華西街夜市: "華西街観光夜市" };
/** 分數越低越前面；null 代表不符合。「信義路」和「信義路五段」視為一樣好 */
function score(key: string, q: string): number | null {
  if (key === q || (key.startsWith(q) && /^[一二三四五六七八九十]+段$/.test(key.slice(q.length)))) return 0;
  return key.startsWith(q) ? 1 : key.includes(q) ? 2 : null;
}
/** near：目前畫面的中心，同樣符合時近的優先 */
export function searchPlaces(index: PlaceIndex, text: string, near?: [number, number], limit = 8): Place[] {
  const all = placeKey(text), alias = ALIAS[all]; if (!all) return [];
  // 「捷運中山站」「中山站」都要找得到「中山」；「板橋區文化路」要先看行政區
  const bare = all.replace(/^(捷運|臺鐵|高鐵|火車)/, "").replace(/(捷運站|火車站|車站|站)$/, ""), wantStation = bare !== all && !!bare;
  const parts = text.trim().split(/\s+/).map(placeKey).filter(Boolean), area = /^((?:..[縣市])?.{1,3}[區鄉鎮市])(.+)$/.exec(all);
  const hits: { p: Place; s: number }[] = [];
  for (const { place: p, key } of index) {
    let s = key === alias ? -1 : score(key, all);
    if (s === null && wantStation && p.kind === "station") { const r = score(key.replace(/(捷運站|火車站|車站|站)$/, ""), bare); s = r === null ? null : r + 0.5; }
    if (s === null && area && placeKey(p.district).endsWith(area[1]!)) { const r = score(key, area[2]!); s = r === null ? null : r + 0.2; }
    if (s === null && parts.length > 1) { const d = placeKey(p.district); if (parts.every((x) => key.includes(x) || d.includes(x)) && parts.some((x) => key.includes(x))) s = 2.5; }
    // 「南投埔里」「臺中市豐原區」：縣市加行政區
    if (s === null && p.kind === "district" && all.length > 2) { const d = placeKey(p.district); if (d === all || d.replace(/^(..)[縣市]/, "$1").startsWith(all)) s = 0; }
    if (s !== null) hits.push({ p, s: s * 100 + ORDER.indexOf(p.kind) + Math.min(key.length, 30) / 40 + (near ? Math.min(Math.hypot(p.at[0] - near[0], p.at[1] - near[1]) * 100, 60) / 6 : 0) });
  }
  const seen = new Set<string>(); // 全台檔和區域檔都有的只列一次
  return hits.sort((a, b) => a.s - b.s).filter(({ p }) => { const k = `${p.name}|${p.kind}|${p.at.join()}`; return !seen.has(k) && !!seen.add(k); }).slice(0, limit).map((h) => h.p);
}
