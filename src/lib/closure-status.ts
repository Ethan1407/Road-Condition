// 機關公告的抓取狀態分兩個檔：GitHub 寫 closures.json，使用者的電腦寫 closures-local.json。這裡合起來給審核頁用。
import type { ClosureStatus } from "./review-store.ts";
import { ms } from "./time.ts";

/** TDX 有每月用量上限，另外記次數 */
export type TdxStatus = ClosureStatus_ & { usage: { month: string; calls: number } };
type ClosureStatus_ = Pick<ClosureStatus, "at" | "sources" | "skipped" | "updates">;
export type LocalStatus = ClosureStatus & { /** 上次全部成功的時間 */ okAt?: string };
export function mergeStatus(github: ClosureStatus | null, saved: LocalStatus | null, tdx: TdxStatus | null = null): ClosureStatus | null {
  if (tdx && github) github = { ...github, sources: [...github.sources, ...tdx.sources], updates: [...github.updates, ...tdx.updates] };
  if (!github || !saved) return github ?? saved;
  // 電腦曾經代抓的來源，GitHub 恢復後就用 GitHub 的
  const back = new Set(github.sources.filter((s) => s.ok).map((s) => s.id)), names = new Set(saved.sources.filter((s) => back.has(s.id)).map((s) => s.name)), local: LocalStatus = { ...saved, sources: saved.sources.filter((s) => !back.has(s.id)), leads: saved.leads.filter((l) => !l.from || !names.has(l.from)), ...(saved.official ? { official: { ...saved.official, checks: saved.official.checks.filter((c) => !names.has(c.from)) } } : {}) };
  const checks = [...(github.official?.checks ?? []), ...(local.official?.checks ?? [])], seen = new Set((local.official?.checks ?? []).map((c) => `${c.event}|${c.date}`)), ours = new Set(local.sources.map((s) => s.id)), urls = new Set(local.leads.map((l) => l.url));
  return {
    ...github, sources: [...github.sources.filter((s) => !ours.has(s.id)), ...local.sources], updates: [...github.updates, ...local.updates],
    leads: [...github.leads.filter((l) => !urls.has(l.url)), ...local.leads].sort((a, b) => b.date.localeCompare(a.date)),
    official: { checks: checks.sort((a, b) => a.date.localeCompare(b.date) || a.url.localeCompare(b.url)), waiting: (github.official?.waiting ?? []).filter((w) => !seen.has(`${w.name}|${w.date}`)) },
  };
}
/** 需要提醒時回傳文字。單次失敗另外由「有來源這次沒有抓到」顯示 */
export function localReminder(s: LocalStatus | null, now: number): string | null {
  if (!s) return "還沒有抓過桃園市交通局和交警大隊的公告";
  if (!s.okAt) return "桃園市交通局和交警大隊的公告還沒有全部成功抓到";
  return now - ms(s.okAt) > 2 * 86_400_000 ? `桃園市交通局和交警大隊的公告已經 ${Math.floor((now - ms(s.okAt)) / 86_400_000)} 天沒有更新` : null;
}
