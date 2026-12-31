// 和 checked.ts 分開，瀏覽器才不用下載 Zod
import { ms } from "./time.ts";
export const isStale = (at: string, now: number) => now - ms(at) > 48 * 3600_000;
