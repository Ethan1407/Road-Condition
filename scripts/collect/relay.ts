// 從 GitHub 連不上的地方公告：台灣的電腦每天抓一次，整理成 notices.json 放到 live-data 分支，GitHub 每天收集時再讀進來。
// 產生和讀取共用同一個格式，兩邊都檢查個人資料。
import { z } from "zod";
import { draftSchema, type DraftFile } from "../../src/lib/draft.ts";
import { ms } from "../../src/lib/time.ts";
import { REACH_MS } from "../../src/lib/reach.ts";
import { personal } from "./guard.ts";
import { NOTICE_SOURCES } from "./notices.ts";
import type { Lead, Source } from "./run-notices.ts";

export const NOTICES_FILE = "https://raw.githubusercontent.com/Ethan1407/Road-Condition/live-data/notices.json", STATUS_FILE = "https://raw.githubusercontent.com/Ethan1407/Road-Condition/main/data/status/closures.json";
const time = z.iso.datetime({ offset: true }), url = z.url({ protocol: /^https?$/ }).max(500), id = z.string().refine((x) => NOTICE_SOURCES.some((s) => s.id === x && !s.local), "不認得的來源");
export const relaySchema = z.strictObject({
  v: z.literal(1), at: time, sources: z.array(z.strictObject({ id, ok: z.boolean(), count: z.number().int().min(0), okAt: time.optional(), error: z.string().max(200).optional() })).max(40),
  leads: z.array(z.strictObject({ title: z.string().max(200), url, date: z.iso.date(), from: z.string().max(40) })).max(300), drafts: z.array(draftSchema).max(200),
});
export type Relay = z.infer<typeof relaySchema>;
/** 網站明白拒絕（403 等）就不換地方再抓 */
export const refused = (s: Pick<Source, "error">): boolean => /網站拒絕|robots\.txt|機器人驗證/.test(s.error ?? "");
/** 要由電腦代抓的：GitHub 這次沒抓到、也不是被拒絕的 */
export const relayIds = (github: readonly Source[]): string[] => github.filter((s) => s.enabled && !s.ok && !refused(s) && NOTICE_SOURCES.some((n) => n.id === s.id && !n.local && !n.refuses)).map((s) => s.id);

/** 可能含個人資料的草稿和線索直接不送 */
export function makeRelay(at: string, sources: readonly Source[], leads: readonly Lead[], drafts: readonly DraftFile[]): { file: Relay; dropped: number } {
  const l = leads.filter((x) => !personal(x)), d = drafts.filter((x) => !personal(x));
  return { dropped: leads.length - l.length + drafts.length - d.length, file: relaySchema.parse({ v: 1, at, sources: sources.map(({ id, ok, count, okAt, error }) => ({ id, ok, count, ...(okAt ? { okAt } : {}), ...(error ? { error } : {}) })), leads: l.slice(0, 300), drafts: d.slice(0, 200) }) };
}
const host = (u: string) => new URL(u).host;
/** 讀進 GitHub 的收集結果。只補 GitHub 沒抓到的來源；草稿的縣市、編號和網址要和來源相符 */
export function readRelay(raw: unknown, github: readonly Source[], now: number): { sources: Source[]; leads: Lead[]; drafts: DraftFile[] } {
  const r = relaySchema.parse(raw), need = new Set(relayIds(github)), from = new Map(NOTICE_SOURCES.map((s) => [s.id, s]));
  const okAt = new Map(r.sources.flatMap((s) => (s.okAt && need.has(s.id) && ms(s.okAt) <= now + 600_000 && now - ms(s.okAt) <= REACH_MS ? [[s.id, s.okAt] as const] : []))), live = [...okAt.keys()].map((k) => from.get(k)!);
  return {
    sources: github.map((s) => { const t = okAt.get(s.id); return t ? { ...s, relayAt: t } : s; }),
    leads: r.leads.filter((l) => !personal(l) && live.some((s) => s.name === l.from && host(s.url) === host(l.url))),
    drafts: r.drafts.filter((d) => !personal(d) && live.some((s) => d.closure.id.includes(`-${s.id}-`) && d.closure.city.length === 1 && d.closure.city[0] === s.city && d.closure.sources.some((x) => host(x.url) === host(s.url)))),
  };
}
