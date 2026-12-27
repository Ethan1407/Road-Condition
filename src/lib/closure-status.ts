// 機關公告的抓取狀態分兩個檔：GitHub 寫 closures.json，使用者的電腦寫 closures-local.json。這裡合起來給審核頁用。
import type { ClosureStatus } from "./review-store.ts";
import { ms } from "./time.ts";

export type LocalStatus = ClosureStatus & { /** 上次全部成功的時間 */ okAt?: string };
export function mergeStatus(github: ClosureStatus | null, local: LocalStatus | null): ClosureStatus | null {
  if (!github || !local) return github ?? local;
  const checks = [...(github.official?.checks ?? []), ...(local.official?.checks ?? [])], seen = new Set((local.official?.checks ?? []).map((c) => `${c.event}|${c.date}`)), ours = new Set(local.sources.map((s) => s.id));
  return {
    ...github, sources: [...github.sources.filter((s) => !ours.has(s.id)), ...local.sources], updates: [...github.updates, ...local.updates],
    leads: [...github.leads, ...local.leads].sort((a, b) => b.date.localeCompare(a.date)),
    official: { checks: checks.sort((a, b) => a.date.localeCompare(b.date) || a.url.localeCompare(b.url)), waiting: (github.official?.waiting ?? []).filter((w) => !seen.has(`${w.name}|${w.date}`)) },
  };
}
/** 需要提醒時回傳文字。單次失敗另外由「有來源這次沒有抓到」顯示 */
export function localReminder(s: LocalStatus | null, now: number): string | null {
  if (!s) return "還沒有抓過桃園市交通局的公告";
  if (!s.okAt) return "桃園市交通局的公告還沒有成功抓到";
  return now - ms(s.okAt) > 2 * 86_400_000 ? `桃園市交通局的公告已經 ${Math.floor((now - ms(s.okAt)) / 86_400_000)} 天沒有更新` : null;
}
