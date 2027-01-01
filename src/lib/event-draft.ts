// 活動草稿的格式與審核規則。瀏覽器和伺服器端共用。
import { z } from "zod";
import { HISTORY_START } from "./config.ts";
import { eventSchema, type SportsEvent } from "./schema.ts";
import { addDays, weekday } from "./time.ts";

export const eventDraftSchema = z.strictObject({
  /** 收集時發現的疑問，例如兩個來源日期不同 */
  issues: z.array(z.string().max(300)),
  /** 使用者改過的草稿，之後的自動收集不會覆蓋 */
  edited: z.boolean().optional(),
  event: eventSchema,
});
export type EventDraft = z.infer<typeof eventDraftSchema>;
/** blocking 不能核准；warnings 要細看，不能用「全選」帶過 */
export function inspectEvent(d: EventDraft, today: string): { blocking: string[]; warnings: string[] } {
  const e = d.event, blocking: string[] = [], warnings = d.edited ? [] : [...d.issues];
  if (!e.venue.city) blocking.push("沒有縣市");
  if (e.startDate < HISTORY_START || e.startDate > addDays(today, 550)) blocking.push(`日期不合理（${e.startDate}）`);
  if (!d.edited && !e.endDate && weekday(e.startDate) >= 1 && weekday(e.startDate) <= 4) warnings.push("日期是平日，請確認");
  return { blocking, warnings };
}
export const isReady = (d: EventDraft, today: string) => { const r = inspectEvent(d, today); return !r.blocking.length && !r.warnings.length; };
export type CollectStatus = {
  at: string; sources: { id: string; name: string; enabled: boolean; ok: boolean; count: number; error?: string; /** 連續失敗幾次 */ fails?: number; /** 最後一次抓到的時間 */ okAt?: string; /** GitHub 抓不到、由台灣的電腦送來的時間 */ relayAt?: string }[];
  found: number; onlyOne: number; undated: { name: string; url: string }[]; updates: { id: string; name: string; text: string }[];
  /** 未來的草稿，來源這次都正常，卻找不到它了：可能改期或取消 */
  gone?: { id: string; name: string }[];
};
export type { SportsEvent };
