// 警廣只在使用者的電腦上抓，狀態和 GitHub 的分開存，兩邊才不會互相覆蓋。
import { ms } from "./time.ts";
export type PbsStatus = { at: string; okAt?: string; count: number; error?: string; skipped: Record<string, number>; updates: { id: string; title: string }[] };
type Run = { at: string; count: number; skipped: Record<string, number>; updates: PbsStatus["updates"] } | { at: string; error: string };
export const nextPbs = (before: PbsStatus | null, r: Run): PbsStatus => ("error" in r ? { ...(before ?? { count: 0, skipped: {}, updates: [] }), at: r.at, error: r.error } : { ...r, okAt: r.at });
/** 需要提醒時回傳文字 */
export function pbsReminder(s: PbsStatus | null, now: number): string | null {
  if (!s?.okAt) return s?.error ? `警廣路況沒有抓到：${s.error}` : "還沒有抓過警廣路況";
  const days = Math.floor((now - ms(s.okAt)) / 86_400_000);
  if (now - ms(s.okAt) > 2 * 86_400_000) return `警廣路況已經 ${days} 天沒有更新，可能漏掉新的施工`;
  return s.error ? `警廣路況最近一次沒有抓到：${s.error}` : null;
}
