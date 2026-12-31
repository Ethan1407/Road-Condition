// 另外把公告對到近期活動，和已核准的封路比對。
// npm run collect:closures：機關公告。水利處、新工處的施工封閉寫成草稿，其他列成可能漏掉的線索。GitHub 每天執行。
// 加 --local 只抓 GitHub 連不上的來源，以及 GitHub 最近一次沒抓到的，由 npm run update 在使用者的電腦上執行，狀態另存一個檔。
import path from "node:path";
import { COVERED_CITY_NAMES } from "../src/lib/config.ts";
import type { EventDraft } from "../src/lib/event-draft.ts";
import type { Closure, SportsEvent } from "../src/lib/schema.ts";
import type { LocalStatus } from "../src/lib/closure-status.ts";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { addDays, toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { bodyOf, isLead, lastDate, NOTICE_SOURCES, noticeDraft } from "./collect/notices.ts";
import { mostOk } from "../src/lib/checked.ts";
import { diffs, findEvent, updateDraft, waiting } from "./collect/official.ts";
import { isFast } from "./collect/pbs.ts";

const LOCAL = process.argv.includes("--local"); if (LOCAL && process.env.GITHUB_ACTIONS === "true") { console.error("這些來源只在使用者的電腦上抓"); process.exit(1); }
const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, LOCAL ? "status/closures-local.json" : "status/closures.json"), f = new Fetcher();
const before = readJson<LocalStatus>(STATUS), { keep, out, all: every } = keeper(root), leads: ClosureStatus["leads"] = [], skipped: Record<string, number> = {};
const missed = new Set(LOCAL ? readJson<ClosureStatus>(path.join(root, "status/closures.json"))?.sources.filter((s) => s.enabled && !s.ok).map((s) => s.id) : []);
const covered = (e: SportsEvent) => !!e.venue.city && (COVERED_CITY_NAMES as readonly string[]).includes(e.venue.city) && e.status === "scheduled";
const mine = every<SportsEvent>("events"), closures = every<Closure>("closures"), events = [...mine, ...every<EventDraft>("drafts/events").map((d) => d.event)].filter(covered), checks: NonNullable<ClosureStatus["official"]>["checks"] = [], found = new Set<string>();
const skip = (w: string) => { skipped[w] = (skipped[w] ?? 0) + 1; };
const sources = await Promise.all(NOTICE_SOURCES.filter((s) => (LOCAL ? s.local || missed.has(s.id) : !s.local)).map(async (s): Promise<ClosureStatus["sources"][number]> => {
  const old = before?.sources.find((x) => x.id === s.id), base = { id: s.id, name: s.name, enabled: s.enabled };
  if (!s.enabled) return { ...base, ok: true, count: 0 };
  try {
    const all = s.parse(await f.text(s.url), s.url), hits = all.filter((n) => n.date >= addDays(today, -60) && isLead(n)); if (!all.length) throw new Error("抓到 0 筆，可能是格式改了");
    // 賽前比對：對到活動的公告不管哪個機關都讀內文
    const used = new Set<string>();
    for (const n of hits) {
      const e = findEvent(n, events, today); if (!e) continue; used.add(n.url); found.add(e.id);
      const c = closures.find((x) => x.eventId === e.id && !closures.some((y) => y.supersedes?.includes(x.id))), body = bodyOf(await f.text(n.url)), d = s.bus ? [] : diffs(n, body, e, c);
      checks.push({ event: e.name, date: e.startDate, title: n.title, url: n.url, from: s.name, diffs: s.bus ? ["公車改道公告，供參考"] : d });
      const x = d.length ? updateDraft(n, body, s, e, d, today, at, { approvedEvent: mine.some((m) => m.id === e.id), closure: c }) : null; if (x) keep(x);
    }
    if (!s.draft) leads.push(...hits.filter((n) => !used.has(n.url) && !isFast(n.title) && !((lastDate(n.title, n.date) ?? today) < today)).map((n) => ({ ...n, from: s.name })));
    else for (const n of hits.filter((x) => !used.has(x.url)).slice(0, 12)) {
      const first = noticeDraft(n, "", s, today, at); if ("skip" in first && first.skip !== "沒有封閉或管制") { skip(first.skip); continue; } // 標題就看得出不用收的，不去抓內文
      const d = noticeDraft(n, bodyOf(await f.text(n.url)), s, today, at); if ("skip" in d) skip(d.skip); else keep(d);
    }
    return { ...base, ok: true, count: all.length };
  } catch (e) { return { ...base, ok: false, count: old?.count ?? 0, error: why(e), fails: (old?.fails ?? 0) + 1 }; }
}));
// 這次沒抓到的機關，保留上次的線索
const lost = new Set(sources.filter((s) => !s.ok).map((s) => s.name));
const status: ClosureStatus = { at, sources, skipped, updates: out.updates.sort((x, y) => x.id.localeCompare(y.id)), leads: [...leads, ...(before?.leads ?? []).filter((l) => l.from && lost.has(l.from))].sort((x, y) => y.date.localeCompare(x.date)), official: { checks: checks.sort((x, y) => x.date.localeCompare(y.date) || x.url.localeCompare(y.url)), waiting: waiting(events, found, today) } };
// 上次成功的時間：本機要兩個機關都抓到；每天自動執行的過半就算，網站上的「最後檢查公告」用這個時間
const always = new Set(NOTICE_SOURCES.filter((s) => s.local).map((s) => s.id)), okAt = (LOCAL ? sources.filter((s) => always.has(s.id)).every((s) => s.ok) : mostOk(sources)) ? at : before?.okAt;
writeJson(STATUS, { ...status, ...(okAt ? { okAt } : {}) });
for (const s of sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}、線索 ${status.leads.length}、賽前比對 ${checks.length} 則${LOCAL ? "" : `（兩週內還沒看到公告 ${status.official!.waiting.length} 場）`}。未收：`, skipped);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
