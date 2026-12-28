// 警廣路況的欄位和文字處理，自動收集和網站的即時狀況共用。
import { CITY_NAMES, COVERED_CITY_NAMES } from "./config.ts";

export type PbsRow = { UID: string; srcdetail: string; roadtype: string; areaNm: string; road: string; comment: string; happendate: string; happentime: string; modDttm: string; x1: string; y1: string; direction: string };
export const FAST = /國道|高速公路|快速|台\s*(61|62|64|65|66|68)\s*(甲|乙)?\s*線|市民高架|水快|水源快速|洲美快|洲美高架|環快|建國高架|新生高架/;
/** 座標有時會填錯，文字提到其他縣市就不收 */
export const ELSEWHERE = new RegExp([...CITY_NAMES.filter((c) => !COVERED_CITY_NAMES.includes(c)), "高楠公路", "南區養護", "中區養護", "東區養護"].join("|"));
/** 「主任王小明說明」這種寫法，只留職稱 */
export const NAMED = /(主任|處長|科長|局長|所長|隊長|股長|組長|司長|工程司|發言人)(?!說明|表示|指出|強調|提醒|呼籲|補充)[\p{Script=Han}○]{2,3}?(說明|表示|指出|強調|提醒|呼籲|補充|說(?=[,，:：])|(?=[\s,，、(（]|$))/gu;
/** 「王小明主任」：姓名在職稱前面，前面是單位名（處、局、所…）的不算 */
export const NAME_FIRST = /(^|[\s,，。;；、:：(（])[\p{Script=Han}○]{1,2}(?![處局所科隊課室部會組段])[\p{Script=Han}○](主任|處長|科長|局長|所長|隊長|股長|組長|司長|工程司|發言人)(?=[\s,，、:：說表指強提呼補])/gu;
/** 去掉電話、信箱和聯絡人姓名 */
export const scrub = (s: string) => s.replace(/\r/g, "").replace(/(?:\+?886[-\s]?|0)\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?:#\d+)?/g, "（電話省略）").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "（信箱省略）").replace(/(記者|聯絡人|承辦人|負責人)[:：]?\s*[\p{Script=Han}○]{2,14}/gu, "$1（姓名省略）").replace(NAMED, "$1$2").replace(NAME_FIRST, "$1$2").trim();
export const agency = (s: string) => s.replace(/[-+].*$/, "").replace(/(FAX|記者.*|臺北臺|臺北分臺)$/g, "").trim();
export const roadName = (r: PbsRow) => /台\s*\d+\s*[甲乙丙丁]?\s*線/.exec(`${r.areaNm} ${r.comment}`.normalize("NFKC"))?.[0].replace(/\s/g, "") ?? /([\p{Script=Han}]{2,8}(?:路|街|大道|橋)(?:[一二三四五六七八九十\d]+段)?)/u.exec(r.comment.normalize("NFKC").replace(/【[^】]*】|封閉|施工時間|管制路段|管制範圍|管制地點/g, " "))?.[1] ?? "";
