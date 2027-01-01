// 22 縣市的代碼、名稱和分區。封路資料依分區切檔，畫面依縣市顯示。
export const COUNTIES = {
  taipei: "臺北市", new_taipei: "新北市", keelung: "基隆市", taoyuan: "桃園市", hsinchu_city: "新竹市", hsinchu: "新竹縣",
  miaoli: "苗栗縣", taichung: "臺中市", changhua: "彰化縣", nantou: "南投縣", yunlin: "雲林縣",
  chiayi_city: "嘉義市", chiayi: "嘉義縣", tainan: "臺南市", kaohsiung: "高雄市", pingtung: "屏東縣",
  yilan: "宜蘭縣", hualien: "花蓮縣", taitung: "臺東縣", penghu: "澎湖縣", kinmen: "金門縣", lienchiang: "連江縣",
} as const;
export type CountyCode = keyof typeof COUNTIES;
export type CountyName = (typeof COUNTIES)[CountyCode];
export const COUNTY_CODES = Object.keys(COUNTIES) as [CountyCode, ...CountyCode[]];
export const COUNTY_NAMES = Object.values(COUNTIES) as [CountyName, ...CountyName[]];
export const isCounty = (s: string | null | undefined): s is CountyCode => !!s && Object.hasOwn(COUNTIES, s);
const BY_NAME = new Map(Object.entries(COUNTIES).map(([k, v]) => [v as string, k as CountyCode]));
/** 名稱換成代碼，「台」「臺」都可以 */
export const countyCode = (name: string): CountyCode | undefined => BY_NAME.get(name.replaceAll("台", "臺"));

/** 封路資料檔的分區。同一筆封路跨區時，每一區都有一份 */
export const REGIONS = {
  north: ["taipei", "new_taipei", "keelung", "taoyuan", "hsinchu_city", "hsinchu"],
  central: ["miaoli", "taichung", "changhua", "nantou", "yunlin"],
  south: ["chiayi_city", "chiayi", "tainan", "kaohsiung", "pingtung"],
  east: ["yilan", "hualien", "taitung"],
  islands: ["penghu", "kinmen", "lienchiang"],
} as const satisfies Record<string, readonly CountyCode[]>;
export type Region = keyof typeof REGIONS;
export const REGION_TEXT: Record<Region, string> = { north: "北部", central: "中部", south: "南部", east: "東部", islands: "離島" };
export const REGION_NAMES = Object.keys(REGIONS) as Region[];
export const regionOf = (c: CountyCode): Region => REGION_NAMES.find((r) => (REGIONS[r] as readonly string[]).includes(c))!;

/** 選縣市時地圖要移到的範圍 [西, 南, 東, 北]，取主要陸地 */
export const COUNTY_BOUNDS: Record<CountyCode, [number, number, number, number]> = {
  taipei: [121.457, 24.96, 121.666, 25.21], new_taipei: [121.283, 24.673, 122.007, 25.3], keelung: [121.627, 25.053, 121.81, 25.2], taoyuan: [120.982, 24.587, 121.481, 25.124],
  hsinchu_city: [120.878, 24.713, 121.034, 24.857], hsinchu: [120.91, 24.427, 121.413, 24.945], miaoli: [120.62, 24.288, 121.263, 24.74], taichung: [120.46, 23.999, 121.451, 24.442],
  changhua: [120.235, 23.788, 120.683, 24.197], nantou: [120.618, 23.436, 121.35, 24.247], yunlin: [120.09, 23.501, 120.736, 23.83], chiayi_city: [120.391, 23.443, 120.51, 23.513],
  chiayi: [120.08, 23.216, 120.955, 23.638], tainan: [120.026, 22.887, 120.657, 23.413], kaohsiung: [120.173, 22.46, 121.049, 23.472], pingtung: [120.394, 21.896, 120.905, 22.885],
  yilan: [121.316, 24.31, 121.965, 25.002], hualien: [120.987, 23.098, 121.774, 24.371], taitung: [120.742, 22.25, 121.62, 23.443], penghu: [119.31, 23.18, 119.73, 23.8], kinmen: [118.21, 24.38, 118.5, 24.54], lienchiang: [119.9, 25.93, 120.52, 26.39],
};
/** 全台主要範圍：只貼著本島，不含外島。外島有封路時地圖邊緣另外有按鈕 */
export const TAIWAN_BOUNDS: [[number, number], [number, number]] = [[120.03, 21.89], [122.01, 25.3]];
