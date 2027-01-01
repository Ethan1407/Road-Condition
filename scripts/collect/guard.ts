// 自動提交前的把關。草稿會直接公開，沒有人先看過。
import type { SportsEvent } from "../../src/lib/schema.ts";
import type { CollectStatus } from "../../src/lib/event-draft.ts";
import { NAME_FIRST, NAMED, scrub } from "./pbs.ts";

const PRIVATE = [/(?<![\d./=_-])(?:\+?886[-\s]?|0)(?:9\d{2}[-\s]?\d{3}[-\s]?\d{3}|[2-8]\d?[-\s)]\s?\d{3,4}[-\s]?\d{3,4})(?!\d)/, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i];
/** 主辦欄位只有兩三個字時多半是人名，不收 */
export function cleanEvent(e: SportsEvent): SportsEvent {
  const { organizer, ...rest } = e, o = organizer && scrub(organizer);
  return { ...rest, name: scrub(e.name), venue: { ...e.venue, name: scrub(e.venue.name) }, distances: e.distances.map(scrub), ...(o && !/^\p{Script=Han}{2,3}(先生|小姐|老師|教練)?$/u.test(o) ? { organizer: o } : {}) };
}
function strings(v: unknown): string[] { return typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []; }
/** 裡面有沒有像電話、信箱或姓名的文字。網址不看 */
export const personal = (v: unknown): boolean => strings(v).some((s) => !/^https?:/.test(s) && (PRIVATE.some((r) => r.test(s)) || new RegExp(NAMED.source.replace("|(?=[\\s,，、(（]|$)", ""), "u").test(s) || new RegExp(NAME_FIRST.source, "u").test(s)));
/** changes 來自 git status --porcelain -z。回傳不能提交的原因 */
export function guard(changes: string, read: (file: string) => string): string[] {
  return changes.split("\0").filter(Boolean).flatMap((line) => {
    const code = line.slice(0, 2).trim(), file = line.slice(3);
    if (!/^data\/(drafts|status|unverified)\/[\w/.-]+\.json$/.test(file) || file.includes("..")) return [`不能自動修改：${file}`];
    if (code === "D" && file.startsWith("data/unverified/")) return []; // 核准、退回後要移除
    if (!["M", "A", "??"].includes(code)) return [`只能新增或修改，不能 ${code}：${file}`];
    return personal(JSON.parse(read(file))) ? [`可能含有電話、信箱或姓名：${file}`] : [];
  });
}
type Src = CollectStatus["sources"];
/** 全部失敗或連續失敗 3 次才算整次失敗 */
export function verdict(sources: Src): { failed: Src; broken: boolean } {
  const on = sources.filter((s) => s.enabled), failed = on.filter((s) => !s.ok && !s.relayAt); // 由台灣的電腦送來的不算失敗
  return { failed, broken: !on.length || failed.length === on.length || failed.some((s) => (s.fails ?? 1) >= 3) };
}
