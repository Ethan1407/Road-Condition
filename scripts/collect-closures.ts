// 另外把公告對到近期活動，和已核准的封路比對。
// npm run collect:closures：機關公告。水利處、新工處的施工封閉寫成草稿，其他列成可能漏掉的線索。GitHub 每天執行。
// 加 --local 只抓 GitHub 連不上的來源，以及 GitHub 最近一次沒抓到的，由 npm run update 在使用者的電腦上執行，狀態另存一個檔。
import path from "node:path";
import type { EventDraft } from "../src/lib/event-draft.ts";
import type { Closure, SportsEvent } from "../src/lib/schema.ts";
import type { LocalStatus } from "../src/lib/closure-status.ts";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { NOTICE_SOURCES } from "./collect/notices.ts";
import { NOTICES_FILE, readRelay, relayIds } from "./collect/relay.ts";
import { runNotices } from "./collect/run-notices.ts";
import { mostOk } from "../src/lib/checked.ts";
import { waiting } from "./collect/official.ts";

const LOCAL = process.argv.includes("--local"); if (LOCAL && process.env.GITHUB_ACTIONS === "true") { console.error("這些來源只在使用者的電腦上抓"); process.exit(1); }
const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, LOCAL ? "status/closures-local.json" : "status/closures.json"), f = new Fetcher();
const before = readJson<LocalStatus>(STATUS), { keep, out, all: every } = keeper(root);
const missed = new Set(LOCAL ? relayIds(readJson<ClosureStatus>(path.join(root, "status/closures.json"))?.sources ?? []) : []);
const covered = (e: SportsEvent) => !!e.venue.city && e.status === "scheduled";
const mine = every<SportsEvent>("events"), closures = every<Closure>("closures"), events = [...mine, ...every<EventDraft>("drafts/events").map((d) => d.event)].filter(covered);
const ran = await runNotices({ sources: NOTICE_SOURCES.filter((s) => (LOCAL ? s.local || missed.has(s.id) : !s.local)), http: f, mine, events, closures, before: before?.sources, today, at, keep }), { leads, skipped, checks, found } = ran; let { sources } = ran;
// 台灣的電腦每天送來的地方公告。沒有檔案、格式不對都不影響其他來源
if (!LOCAL) try {
  const r = readRelay(JSON.parse(await new Fetcher({ cache: null }).text(NOTICES_FILE)), sources, now); sources = r.sources;
  const gone = new Set(closures.flatMap((c) => c.supersedes ?? [])); leads.push(...r.leads);
  // 要取代的那一筆已經不在或已被取代，就是電腦上的資料太舊
  for (const d of r.drafts) if ((d.closure.supersedes ?? []).every((x) => closures.some((c) => c.id === x) && !gone.has(x))) keep(d);
} catch (e) { console.log(`沒有讀到電腦送來的地方公告：${why(e)}`); }
// 這次沒抓到的機關，保留上次的線索
const lost = new Set(sources.filter((s) => s.enabled && !s.ok && !s.relayAt).map((s) => s.name));
const status: ClosureStatus = { at, sources, skipped, updates: out.updates.sort((x, y) => x.id.localeCompare(y.id)), leads: [...leads, ...(before?.leads ?? []).filter((l) => l.from && lost.has(l.from))].sort((x, y) => y.date.localeCompare(x.date)), official: { checks: checks.sort((x, y) => x.date.localeCompare(y.date) || x.url.localeCompare(y.url)), waiting: waiting(events, found, today) } };
// 上次成功的時間：本機要兩個機關都抓到；每天自動執行的過半就算，網站上的「最後檢查公告」用這個時間
const always = new Set(NOTICE_SOURCES.filter((s) => s.local).map((s) => s.id)), okAt = (LOCAL ? sources.filter((s) => s.enabled && always.has(s.id)).every((s) => s.ok) : mostOk(sources)) ? at : before?.okAt;
writeJson(STATUS, { ...status, ...(okAt ? { okAt } : {}) });
for (const s of sources) console.log(s.enabled ? `${s.ok ? "成功" : s.relayAt ? "電腦代抓" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}` : `停用　${s.name}`);
console.log(`新增封路草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}、線索 ${status.leads.length}、賽前比對 ${checks.length} 則${LOCAL ? "" : `（兩週內還沒看到公告 ${status.official!.waiting.length} 場）`}。未收：`, skipped);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
