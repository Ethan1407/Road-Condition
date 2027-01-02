// 和 checked.ts 分開，瀏覽器才不用下載 Zod
import { ms } from "./time.ts";
/** late 超過 48 小時、old 超過 7 天沒有成功檢查 */
export const staleness = (at: string, now: number): "late" | "old" | null => { const h = (now - ms(at)) / 3600_000; return h > 7 * 24 ? "old" : h > 48 ? "late" : null; };
