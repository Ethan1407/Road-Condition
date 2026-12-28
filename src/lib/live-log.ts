// 上線後記錄坍方和省道封閉的開始、結束時間。不存來源的原文。
import type { LiveItem } from "./live-types.ts";
import { ms } from "./time.ts";
/** end 是 null 代表來源沒有再說明什麼時候結束 */
export type LogItem = { id: string; title: string; start: string; end: string | null };
export function addLog(old: LogItem[], found: Pick<LiveItem, "id" | "title" | "start" | "end">[], launch: string): LogItem[] {
  const all = new Map(old.map((i) => [i.id, i])), from = ms(`${launch}T00:00:00+08:00`);
  for (const { id, title, start, end } of found) { const was = all.get(id); if (was || end === null || ms(end) >= from) all.set(id, { id, title, start, end: end ?? was?.end ?? null }); }
  return [...all.values()].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
