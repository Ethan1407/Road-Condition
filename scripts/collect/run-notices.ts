// 抓各機關公告的共用流程。GitHub 每天的收集、npm run update 和台灣電腦的每日轉送都用這一支，差別只在要抓哪些來源、結果放哪裡。
import type { DraftFile } from "../../src/lib/draft.ts";
import type { ClosureStatus } from "../../src/lib/review-store.ts";
import type { Closure, SportsEvent } from "../../src/lib/schema.ts";
import { addDays } from "../../src/lib/time.ts";
import { text } from "./events.ts";
import { type Fetcher, why } from "./http.ts";
import { bodyOf, isLead, lastDate, noticeDraft, type NoticeSource } from "./notices.ts";
import { diffs, findEvent, updateDraft } from "./official.ts";
import { isFast } from "./pbs.ts";

export type Source = ClosureStatus["sources"][number];
export type Lead = ClosureStatus["leads"][number];
type Ask = { sources: readonly NoticeSource[]; http: Pick<Fetcher, "text">; /** 已核准的活動 */ mine: readonly SportsEvent[]; /** 已核准的和草稿裡的活動 */ events: SportsEvent[]; closures: readonly Closure[]; before: readonly Source[] | undefined; today: string; at: string; keep: (d: DraftFile) => void; /** 草稿做不成的也列成線索 */ leadsToo?: boolean };
export async function runNotices({ sources, http: f, mine, events, closures, before, today, at, keep, leadsToo = false }: Ask) {
  const leads: Lead[] = [], skipped: Record<string, number> = {}, checks: NonNullable<ClosureStatus["official"]>["checks"] = [], found = new Set<string>();
  const done = await Promise.all(sources.map(async (s): Promise<Source> => {
    const old = before?.find((x) => x.id === s.id), on = s.enabled && !s.refuses, base = { id: s.id, name: s.name, enabled: on };
    const lead = (n: (typeof leads)[number]) => { if (!isFast(n.title) && !((lastDate(n.title, n.date) ?? today) < today)) leads.push({ title: n.title, url: n.url, date: n.date, from: s.name }); };
    if (!on) return { ...base, ok: false, count: 0 }; // 停用或拒絕讀取的不發請求，也不算成功
    try {
      const html = await f.text(s.url), all = s.parse(html, s.url), hits = all.filter((n) => n.date >= addDays(today, -60) && isLead(n)); if (!all.length) throw new Error(`抓到 0 筆，可能是格式改了（網頁標題「${text(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 40)}」，${html.length} 字）`);
      // 賽前比對：對到活動的公告不管哪個機關都讀內文
      const used = new Set<string>();
      for (const n of hits) {
        const e = findEvent(n, events, today); if (!e) continue; used.add(n.url); found.add(e.id);
        const c = closures.find((x) => x.eventId === e.id && !closures.some((y) => y.supersedes?.includes(x.id))), body = bodyOf(await f.text(n.url), n.title), d = s.bus ? [] : diffs(n, body, e, c);
        checks.push({ event: e.name, date: e.startDate, title: n.title, url: n.url, from: s.name, diffs: s.bus ? ["公車改道公告，供參考"] : d });
        const x = d.length ? updateDraft(n, body, s, e, d, today, at, { approvedEvent: mine.some((m) => m.id === e.id), closure: c }) : null; if (x) keep(x);
      }
      if (!s.draft) hits.filter((n) => !used.has(n.url)).forEach(lead);
      else for (const n of hits.filter((x) => !used.has(x.url)).slice(0, 12)) {
        const skip = (w: string) => { skipped[w] = (skipped[w] ?? 0) + 1; if (leadsToo && /沒有/.test(w)) lead(n); };
        const first = noticeDraft(n, "", s, today, at); if ("skip" in first && first.skip !== "沒有封閉或管制") { skip(first.skip); continue; } // 標題就看得出不用收的，不去抓內文
        const d = noticeDraft(n, bodyOf(await f.text(n.url)), s, today, at); if ("skip" in d) skip(d.skip); else keep(d);
      }
      return { ...base, ok: true, count: all.length, okAt: at };
    } catch (e) { return { ...base, ok: false, count: old?.count ?? 0, error: why(e), fails: (old?.fails ?? 0) + 1, ...(old?.okAt ? { okAt: old.okAt } : {}) }; }
  }));
  return { sources: done, leads, skipped, checks, found };
}
