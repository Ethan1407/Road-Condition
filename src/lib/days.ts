// 首頁的日期快捷鈕。都以「今天」計算，不寫死日期。
import { addDays, weekday } from "./time.ts";
export type Span = { date: string | null; until: string | null };
/** 最近的週六到週日；今天是週日時只剩今天 */
export function weekend(today: string): { from: string; to: string } { const w = weekday(today); return w === 0 ? { from: today, to: today } : { from: addDays(today, 6 - w), to: addDays(today, 7 - w) }; }
export const nextWeekend = (today: string) => weekend(addDays(weekend(today).to, 1));
/** date 是 null 代表「今天」：網址不寫日期，過了午夜會自己換成新的今天 */
export function presets(today: string): { key: string; label: string; from: string; to: string }[] {
  const w = weekend(today), n = nextWeekend(today);
  return [{ key: "today", label: "今天", from: today, to: today }, { key: "tomorrow", label: "明天", from: addDays(today, 1), to: addDays(today, 1) }, { key: "weekend", label: "這週末", ...w }, ...(w.from === today && w.to === today ? [{ key: "next", label: "下週末", ...n }] : [])];
}
