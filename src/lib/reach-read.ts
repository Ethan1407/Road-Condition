// 讀抓取紀錄並核對格式。和 reach.ts 分開，瀏覽器才不用下載 zod。
import { z } from "zod";
import type { Reach } from "./reach.ts";
import { ms } from "./time.ts";

const time = z.iso.datetime({ offset: true }), file = z.object({ at: time, sources: z.array(z.object({ id: z.string(), enabled: z.boolean().optional(), ok: z.boolean(), /** 從 GitHub 抓到 */ okAt: time.optional(), /** 由台灣的電腦抓到後送來 */ relayAt: time.optional() })) });
/** 讀每天的抓取紀錄。格式不對時回傳 null；時間在未來的不算 */
export function readReach(raw: unknown, /** 不寫就用紀錄本身的時間 */ now?: string): Reach | null {
  const r = file.safeParse(raw); if (!r.success) return null; const at = now ?? r.data.at, ok: Record<string, string> = {};
  for (const s of r.data.sources) { if (s.enabled === false) continue; /* 停用的不算抓得到 */ const t = [s.ok ? r.data.at : undefined, s.okAt, s.relayAt].filter((x): x is string => !!x && ms(x) <= ms(at) + 10 * 60_000).sort((a, b) => ms(b) - ms(a))[0]; if (t) ok[s.id] = t; }
  return { at, ok };
}
