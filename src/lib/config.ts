import type { Metadata } from "next";
export const SITE_NAME = "避封港";
export const SITE_HOST = "road-condition.vercel.app";
/** 使用者自己架設的 Umami，程式和收件都在這個網址 */
export const UMAMI_ORIGIN = "https://my-analytics-azure.vercel.app";
/** Umami 瀏覽統計的網站 ID（會出現在網頁裡，不是金鑰）。null 就完全不載入 */
export const UMAMI_WEBSITE_ID: string | null = "8df52b8e-1412-4325-a044-8f1b5b1187b5";
/** 最早可查的日期（開始製作前半年） */
export const HISTORY_START = "2026-06-26";
/** 底圖網址集中在這裡，方便換成其他免費底圖 */
export const BASEMAP_STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" } as const;
/** 底圖樣式裡圖磚來源的名稱，和等多久還沒有就改用內建的簡易底圖 */
export const BASE_SOURCE = "openmaptiles", BASE_WAIT_MS = 6000;
/** 每日抓取上線後改成上線日。更早的日期查無資料時，只能說「沒有這天的紀錄」。 */
export const RECORDS_COMPLETE_FROM: string | null = "2026-12-28";
/** 正式上線日。填了才開始記錄坍方和省道封閉的開始與結束時間 */
export const LAUNCH_DATE: string | null = "2026-12-28";
/** 回報錯誤的地方；表單在 .github/ISSUE_TEMPLATE/report.yml */
export const EVENT_INFO_URL = "https://github.com/Ethan1407/Road-Condition/issues/new?template=event.yml";
export const REPORT_URL = "https://github.com/Ethan1407/Road-Condition/issues/new?template=report.yml";
/** 聯絡信箱。null 就不顯示；填了會公開在網站上 */
export const CONTACT_EMAIL: string | null = null;
/** Google 表單的「預先填入的連結」，用 {title}、{id}、{url} 代表會自動帶入的內容。做法見 docs/operations.md */
export const REPORT_FORM_URL: string | null = null;
export const SITE_URL = `https://${SITE_HOST}`;
/** 每頁共用的社群預覽。圖在建置前就做好（scripts/build-icons.ts），不會每次請求都重畫 */
export const OPEN_GRAPH = { siteName: SITE_NAME, locale: "zh_TW", type: "website", images: [{ url: "/og.png", width: 1200, height: 630, alt: "避封港：全台封路地圖" }] } satisfies NonNullable<Metadata["openGraph"]>;
