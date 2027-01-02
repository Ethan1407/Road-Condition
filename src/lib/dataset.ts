// 讀取、驗證並切分資料。只在建置與腳本中使用，不會進瀏覽器。
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { draftSchema, toClosure } from "./draft.ts";
import { eventDraftSchema } from "./event-draft.ts";
import { closureSchema, eventSchema, type Closure, type SportsEvent } from "./schema.ts";
import { activeOn, inMonths, monthsOf, timing } from "./closures.ts";
import { regionOf, type Region } from "./counties.ts";
import { NO_REACH, type Reach } from "./reach.ts";
import { groupSources } from "./source-groups.ts";
import type { SourceRow } from "./source-types.ts";
import { today, type Window } from "./time.ts";
import { HISTORY_START } from "./config.ts";

function readDir<T>(dir: string, schema: z.ZodType<T>, errors: string[]): T[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).sort().flatMap((f) => {
    const file = path.join(dir, f);
    try {
      const r = schema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
      if (r.success) return [r.data];
      errors.push(`${file}\n${z.prettifyError(r.error)}`);
    } catch (e) { errors.push(`${file}：不是有效的 JSON（${(e as Error).message}）`); }
    return [];
  });
}

export type Dataset = { closures: Closure[]; events: SportsEvent[]; draftIds: string[] };
export function loadDataset(root: string, opts: { drafts: boolean; allowTest?: boolean }): Dataset {
  const errors: string[] = [], draftRoot = path.join(root, "drafts");
  const closures = readDir(path.join(root, "closures"), closureSchema, errors), events = readDir(path.join(root, "events"), eventSchema, errors);
  for (const c of closures) if (c.verification !== "verified") errors.push(`${c.id}：data/closures 只能放已審核的資料`);
  // 未確認的政府公告正式網站也會顯示。已核准或已退回的就算檔案還在也不用
  const done = new Set(closures.map((c) => c.id)), no = path.join(root, "rejected/closures"); if (fs.existsSync(no)) for (const f of fs.readdirSync(no, { recursive: true, encoding: "utf8" })) if (f.endsWith(".json")) done.add(path.basename(f, ".json"));
  const pending = readDir(path.join(root, "unverified"), closureSchema, errors).filter((c) => !done.has(c.id));
  for (const c of pending) if (c.verification !== "unverified" || c.basis !== "government") errors.push(`${c.id}：data/unverified 只能放未審核的政府公告`);
  // 預覽時只顯示已經完整的封路草稿；還缺時間或路線的留在 /review 處理
  const drafts = readDir(path.join(draftRoot, "closures"), draftSchema, opts.drafts ? errors : []), taken = new Set([...closures, ...pending].map((c) => c.id));
  const dc = opts.drafts ? drafts.flatMap((d) => { const r = toClosure(d); return r.success && !taken.has(d.closure.id) ? [r.data] : []; }) : [];
  const de = opts.drafts ? readDir(path.join(draftRoot, "events"), eventDraftSchema, errors).map((d) => d.event).filter((e) => e.venue.city && !events.some((x) => x.id === e.id)) : [];
  const [allC, allE] = link([...closures, ...pending, ...dc], [...events, ...de], new Set(drafts.map((d) => d.closure.id)));
  check(allC, allE, errors, opts.allowTest ?? false);
  if (errors.length) throw new Error("資料有問題：\n\n" + errors.join("\n\n"));
  return { closures: allC, events: allE, draftIds: [...dc, ...de].map((x) => x.id) };
}

/** 活動和封路分開審核：另一邊還沒核准時，先當成沒有那筆資料，而不是讓建置失敗。活動的封路狀態一律由實際的封路資料決定。 */
function link(closures: Closure[], events: SportsEvent[], draftIds: Set<string>): [Closure[], SportsEvent[]] {
  const eid = new Set(events.map((e) => e.id)), cid = new Set(closures.map((c) => c.id));
  const c = closures.map((x) => ({
    ...x, eventId: x.eventId && eid.has(x.eventId) ? x.eventId : undefined,
    supersedes: x.supersedes?.filter((id) => cid.has(id) || !(draftIds.has(id) || x.verification !== "verified")), // 舊公告還是草稿，本來就不會公開
  }));
  const e = events.map((x) => ({ ...x, closureStatus: closureStatusOf(x.id, c) ?? (x.closureStatus === "none" ? "none" as const : "not_announced" as const) }));
  return [c, e];
}
function closureStatusOf(eventId: string, closures: Closure[]): "announced" | "estimated" | null {
  const mine = closures.filter((c) => c.eventId === eventId && c.status !== "cancelled");
  return mine.some((c) => c.status === "confirmed") ? "announced" : mine.length ? "estimated" : null;
}

function check(closures: Closure[], events: SportsEvent[], errors: string[], allowTest: boolean) {
  const cid = new Set<string>(), eid = new Set<string>();
  for (const [list, ids] of [[closures, cid], [events, eid]] as const) for (const x of list) {
    if (ids.has(x.id)) errors.push(`${x.id}：id 重複`); ids.add(x.id);
    if (!allowTest && x.id.startsWith("test-")) errors.push(`${x.id}：測試資料不能放進 data/`);
  }
  for (const c of closures) {
    for (const s of c.supersedes ?? []) if (!cid.has(s) || s === c.id) errors.push(`${c.id}：找不到被取代的公告 ${s}`);
    for (const a of c.aliases ?? []) { if (cid.has(a)) errors.push(`${c.id}：別名 ${a} 還有另一筆資料`); if (closures.some((x) => x !== c && x.aliases?.includes(a) && !x.supersedes?.includes(c.id) && !c.supersedes?.includes(x.id))) errors.push(`${c.id}：別名 ${a} 用了兩次`); }
  }
  for (const e of events) {
    for (const a of e.aliases ?? []) if (eid.has(a)) errors.push(`${e.id}：別名 ${a} 還有另一筆資料`);
    if (!e.venue.city) errors.push(`${e.id}：活動沒有縣市，不能發布`);
    if (e.startDate < HISTORY_START) errors.push(`${e.id}：早於 ${HISTORY_START}`);
    // 「看封路」會打開活動開始那天的地圖，那天沒有封路就會是空的
    const mine = closures.filter((c) => c.eventId === e.id && c.status !== "cancelled" && c.verification === "verified");
    if (mine.length && !activeOn(mine, e.startDate).length) errors.push(`${e.id}：有對應的封路，但 ${e.startDate} 當天沒有任何管制時段`);
  }
}

/** 每場活動封閉的路段，活動列表用 */
export type EventRoads = Record<string, { name: string; windows: Window[] }[]>;
/** 地圖上的封路要連去的活動官方網站 */
export type EventSites = Record<string, string>;
export type DataIndex = { /** closures/soon.json 從哪個月開始有完整資料 */ soonFrom: string; /** 最晚一個有封路的月份 */ lastMonth: string | null; /** 各區有哪些月份的檔案 */ regions: Partial<Record<Region, { months: string[]; open: boolean }>>; eventMonths: string[]; updatedAt: string | null; drafts: boolean; sources: SourceRow[]; /** 建置時各地方來源最後成功的時間 */ reach: Reach };
/** 這個月起、全台的封路合成一個檔案，首頁看半年只要抓一次，不用分別抓二十幾個月份檔 */
export const soonOf = (list: readonly Closure[], month: string): Closure[] => list.filter((c) => inMonths(c, month, "9999-12"));
/** 依區域、月份切檔，看雙北的人不用下載全台資料。沒有結束日、或橫跨 4 個月以上的封路（例如假日常態管制）放在該區的 open.json，任何月份都一起載入，才不會每個月重複下載。跨區的封路每一區都有一份。 */
export function split(d: Dataset, now = Date.now()) {
  const closures: Partial<Record<Region, { months: Record<string, Closure[]>; open: Closure[] }>> = {}, events: Record<string, SportsEvent[]> = {};
  const replaced = new Set(d.closures.filter((c) => c.status !== "cancelled").flatMap((c) => c.supersedes ?? []));
  for (const c of d.closures) { if (c.status === "cancelled" || replaced.has(c.id)) continue; const m = monthsOf(c); const long = m.months.length >= 4;
    for (const r of new Set(c.city.map(regionOf))) { const to = (closures[r] ??= { months: {}, open: [] }); if (m.openFrom || long) to.open.push(c); if (!m.openFrom) for (const k of m.months) if (k >= HISTORY_START.slice(0, 7)) { const list = (to.months[k] ??= []); if (!long) list.push(c); } } }
  for (const e of d.events) (events[e.startDate.slice(0, 7)] ??= []).push(e);
  const roads: EventRoads = {};
  for (const c of d.closures) if (c.eventId && c.status !== "cancelled" && !replaced.has(c.id)) for (const s of c.segments) {
    const list = (roads[c.eventId] ??= []), windows = timing(c, s).windows;
    if (!list.some((x) => x.name === s.name)) list.push({ name: s.name, windows });
  }
  const sources = [...d.closures, ...d.events].flatMap((x) => x.sources);
  const soonFrom = today(now).slice(0, 7), index: DataIndex = {
    soonFrom,
    lastMonth: Object.values(closures).flatMap((v) => Object.keys(v.months)).sort().at(-1) ?? null,
    regions: Object.fromEntries(Object.entries(closures).map(([r, v]) => [r, { months: Object.keys(v.months).filter((m) => v.months[m]!.length).sort(), open: v.open.length > 0 }])), eventMonths: Object.keys(events).sort(),
    updatedAt: sources.map((s) => s.fetchedAt).sort().at(-1) ?? null, drafts: d.draftIds.length > 0, sources: groupSources(sources), reach: NO_REACH,
  };
  return { closures, events, index, roads, soon: soonOf(d.closures.filter((c) => c.status !== "cancelled" && !replaced.has(c.id)), soonFrom), sites: Object.fromEntries(d.events.flatMap((e) => { const u = e.officialUrl ?? e.registration.url; return roads[e.id] && u ? [[e.id, u]] : []; })) as EventSites };
}
