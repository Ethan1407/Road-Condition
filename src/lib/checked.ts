// 「最後檢查公告」：每天的抓取狀態放在公開 repo，抓取本身不會重新部署網站，所以由伺服器讀 repo 的檔案。
import { z } from "zod";
import { readReach } from "./reach-read.ts";
import type { Reach } from "./reach.ts";
import { ms, toIso } from "./time.ts";

export const CHECKED = { url: "https://raw.githubusercontent.com/Ethan1407/Road-Condition/main/data/status/closures.json", keepMs: 10 * 60_000, retryMs: 60_000 } as const;
export type Checked = { /** 上次成功檢查機關公告的時間；讀不到是 null */ at: string | null; /** 各地方來源最後成功的時間，讀不到是 null */ reach: Reach | null };
const time = z.string().refine((s) => /^\d{4}-\d{2}-\d{2}T[\d:]{8}\+08:00$/.test(s) && !Number.isNaN(ms(s)));
const file = z.object({ at: time, okAt: time.optional(), sources: z.array(z.object({ ok: z.boolean(), enabled: z.boolean().optional() })) });
/** 過半的來源有抓到才算一次成功的檢查，停用的不算 */
export const mostOk = (all: { ok: boolean; enabled?: boolean | undefined }[]) => { const s = all.filter((x) => x.enabled !== false); return s.length > 0 && s.filter((x) => x.ok).length * 2 > s.length; };
/** 檔案格式不對或時間在未來時回傳 null，不能猜 */
export function readChecked(raw: unknown, now: number): string | null {
  const r = file.safeParse(raw); if (!r.success) return null;
  const at = r.data.okAt ?? (mostOk(r.data.sources) ? r.data.at : null);
  return at && ms(at) <= now + 10 * 60_000 ? at : null;
}
/** 不管多少人看，10 分鐘內只讀一次；失敗 1 分鐘後才再試 */
export function checkedSource(get: (url: string) => Promise<string>, clock: () => number = Date.now) {
  let last: { until: number; value: Promise<Checked> } | null = null;
  return (): Promise<Checked> => {
    if (last && clock() < last.until) return last.value;
    const value = (async (): Promise<Checked> => { try { const raw = JSON.parse(await get(CHECKED.url)) as unknown, now = clock(); return { at: readChecked(raw, now), reach: readReach(raw, toIso(now)) }; } catch { return { at: null, reach: null }; } })(), mine = { until: clock() + CHECKED.keepMs, value };
    last = mine; void value.then((c) => { if (!c.at) mine.until = clock() + CHECKED.retryMs; });
    return value;
  };
}

