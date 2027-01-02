// 各地方來源最近一次真的抓到公告的時間。涵蓋等級用這個算，抓不到的來源不能算數。
import { ms } from "./time.ts";

/** at：判斷的時間；ok：來源 id → 最後成功時間 */
export type Reach = { at: string; ok: Record<string, string> };
export const NO_REACH: Reach = { at: "1970-01-01T00:00:00+08:00", ok: {} };
export const REACH_MS = 7 * 86_400_000;
export const isReached = (r: Reach, id: string): boolean => { const t = r.ok[id]; return !!t && ms(r.at) - ms(t) <= REACH_MS; };
