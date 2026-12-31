export const SITE_NAME = "避封港";
export const SITE_HOST = "road-condition.vercel.app";
/** 使用者自己架設的 Umami，程式和收件都在這個網址 */
export const UMAMI_ORIGIN = "https://my-analytics-azure.vercel.app";
/** Umami 瀏覽統計的網站 ID（會出現在網頁裡，不是金鑰）。null 就完全不載入 */
export const UMAMI_WEBSITE_ID: string | null = "8df52b8e-1412-4325-a044-8f1b5b1187b5";
/** 最早可查的日期（開始製作前半年） */
export const HISTORY_START = "2026-06-26";
/** 底圖網址集中在這裡，方便換成其他免費底圖 */
export const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const MAP_BOUNDS: [[number, number], [number, number]] = [[121.0, 24.58], [121.95, 25.3]];
/** 每日抓取上線後改成上線日。更早的日期查無資料時，只能說「沒有這天的紀錄」。 */
export const RECORDS_COMPLETE_FROM: string | null = "2026-12-28";
/** 正式上線日。填了才開始記錄坍方和省道封閉的開始與結束時間 */
export const LAUNCH_DATE: string | null = "2026-12-28";
/** 回報錯誤的地方；表單在 .github/ISSUE_TEMPLATE/report.yml */
export const REPORT_URL = "https://github.com/Ethan1407/Road-Condition/issues/new?template=report.yml";
export const CLOSURE_CITIES = { taipei: "臺北市", new_taipei: "新北市", taoyuan: "桃園市" } as const;
export const COVERED_CITY_NAMES: readonly string[] = Object.values(CLOSURE_CITIES);
export const CITY_NAMES = ["臺北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "苗栗縣", "臺中市", "彰化縣", "南投縣", "雲林縣", "嘉義市", "嘉義縣", "臺南市", "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣"] as const;
