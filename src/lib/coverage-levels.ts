// 每個縣市的封路資料收集到什麼程度。啟用或停用地方來源時改這裡；等級只算最近 7 天真的抓到過的來源（reach.ts），會隨每天的抓取紀錄改變。
// 收集程式（scripts/collect/notices.ts）的 id 要和這裡一致，測試會檢查。
import type { Category } from "./closures.ts";
import { COUNTIES, COUNTY_CODES, type CountyCode } from "./counties.ts";
import { isReached, type Reach } from "./reach.ts";

export type LocalSource = { id: string; name: string; /** 這個來源會談到哪些種類 */ kinds: readonly Category[]; /** 從 GitHub 連不上，只有在使用者的電腦執行時才會更新，不算進等級 */ manual?: boolean; /** 縣市政府的綜合新聞，不是專門的交管公告，只能算部分收集 */ general?: boolean };
const RACE = ["race", "event"] as const, WORK = ["roadwork"] as const;
export const LOCAL_SOURCES: Partial<Record<CountyCode, readonly LocalSource[]>> = {
  taipei: [
    { id: "nco", name: "新工處", kinds: WORK }, { id: "heo", name: "水利處", kinds: ["riverside", "floodgate"] },
    { id: "dot", name: "交通局", kinds: RACE }, { id: "td", name: "交通警察大隊", kinds: RACE },
  ],
  new_taipei: [{ id: "ntpw", name: "工務局", kinds: WORK }, { id: "nttraffic", name: "交通局", kinds: RACE }],
  taoyuan: [
    { id: "tyopc", name: "新工處", kinds: WORK }, { id: "tyoram", name: "養工處", kinds: WORK },
    ...(["daxi", "taoyuan", "zhongli", "pingzhen", "bade", "yangmei", "guishan", "dayuan", "longtan"] as const).map((d, i) => ({ id: `ty${d}`, name: `${["大溪", "桃園", "中壢", "平鎮", "八德", "楊梅", "龜山", "大園", "龍潭"][i]!}警分局`, kinds: RACE })),
    { id: "tytraffic", name: "交通局", kinds: RACE, manual: true }, { id: "tytpd", name: "交警大隊（最新消息）", kinds: RACE, manual: true }, { id: "tytpdinfo", name: "交警大隊（交通訊息）", kinds: RACE, manual: true },
  ],
  // 種類只寫 2026-12-31 查證時真的在該網站看過的公告，不是機關可能會管的範圍
  taichung: [{ id: "tccon", name: "建設局", kinds: WORK }, { id: "tctraffic", name: "交通局", kinds: WORK }, { id: "tcpolice", name: "交通警察大隊", kinds: ["event"] }],
  yilan: [{ id: "yilan", name: "縣政府新聞", kinds: ["race", "event", "roadwork"], general: true }],
  nantou: [{ id: "sunmoon", name: "日月潭國家風景區管理處", kinds: ["event"], general: true }],
  hualien: [{ id: "hlpolice", name: "縣警察局", kinds: ["roadwork", "mountain"] }],
  tainan: [{ id: "tntraffic", name: "交通局", kinds: ["race", "event", "roadwork"] }],
  kaohsiung: [{ id: "khtraffic", name: "交通局", kinds: ["event"] }],
  taitung: [{ id: "taitung", name: "縣政府新聞", kinds: ["event", "roadwork", "mountain"], general: true }],
  hsinchu_city: [{ id: "hctraffic", name: "交通處", kinds: RACE }],
  hsinchu: [{ id: "hsinchu", name: "縣政府新聞", kinds: ["event"], general: true }],
  pingtung: [{ id: "pingtung", name: "縣政府新聞", kinds: ["race"], general: true }],
  miaoli: [{ id: "miaoli", name: "交通安全網", kinds: ["event"], general: true }],
  changhua: [{ id: "chpolice", name: "縣警察局", kinds: ["event"], general: true }],
  penghu: [{ id: "phpolice", name: "縣警察局", kinds: ["event"], general: true }],
  kinmen: [{ id: "kinmen", name: "縣政府公告", kinds: ["race", "roadwork"], general: true }],
};
/** 全台都有的來源 */
export const NATIONAL_SOURCES = ["公路局省道封閉示警", "警察廣播電臺通報", "全台賽事行事曆"] as const;

export type Level = "full" | "partial" | "basic";
export const LEVEL_NAME: Record<Level, string> = { full: "每天檢查", partial: "部分收集", basic: "基本" };
export const LEVEL_TEXT: Record<Level, string> = { full: "每天檢查當地的交管和施工公告，仍可能漏收", partial: "可能漏掉市區封路", basic: "目前只有省道和通報資料" };
const NEED: Category[] = ["race", "roadwork", "event"];
const auto = (c: CountyCode) => (LOCAL_SOURCES[c] ?? []).filter((s) => !s.manual);
export function levelOf(c: CountyCode, reach: Reach): Level {
  const on = auto(c).filter((s) => isReached(reach, s.id)); if (!on.length) return "basic";
  return NEED.every((k) => on.some((s) => !s.general && s.kinds.includes(k))) ? "full" : "partial";
}
/** 有設定地方來源，但最近 7 天一個都沒抓到 */
export const isCut = (c: CountyCode, reach: Reach): boolean => auto(c).length > 0 && levelOf(c, reach) === "basic";
export const levelText = (c: CountyCode, reach: Reach): string => (isCut(c, reach) ? "地方公告目前抓不到，只有省道和通報資料" : LEVEL_TEXT[levelOf(c, reach)]);
/** 這個縣市的地方來源最後一次成功檢查的時間 */
export const lastReached = (c: CountyCode, reach: Reach): string | null => auto(c).flatMap((s) => reach.ok[s.id] ?? []).sort().at(-1) ?? null;
export const sourcesFor = (c: CountyCode, k: Category): string[] => [...new Set((LOCAL_SOURCES[c] ?? []).filter((s) => s.kinds.includes(k)).map((s) => s.name))];
/** 查不到封路時要接著說的話。等級越低說得越保守 */
export const emptyText = (c: CountyCode, reach: Reach): string => isCut(c, reach) ? "這裡的地方公告目前抓不到，市區封路多半查不到，出發前一定要查當地公告。" : ({ full: "沒有查到不代表沒有封路，出發前請再確認主管機關公告。", partial: "這裡的資料不完整，可能有封路沒有收錄，出發前請查當地公告。", basic: "這裡還沒有地方機關的公告來源，市區封路多半查不到，出發前一定要查當地公告。" })[levelOf(c, reach)];
/** 看全台時用最保守的說法 */
export const levelsOf = (list: readonly CountyCode[], reach: Reach) => { const by: Record<Level, CountyCode[]> = { full: [], partial: [], basic: [] }; for (const c of list) by[levelOf(c, reach)].push(c); return by; };
export const allLevels = (reach: Reach) => COUNTY_CODES.map((c) => ({ code: c, name: COUNTIES[c], level: levelOf(c, reach) }));
