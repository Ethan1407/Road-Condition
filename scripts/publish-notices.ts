// 每天一次：在台灣的電腦抓 GitHub 連不上的地方公告，整理成草稿送到 live-data 分支。不會改動這台電腦上的專案檔案，也不會送到 main。
// --dry：只印出結果，不送出。說明在 docs/live-radio.md。
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EventDraft } from "../src/lib/event-draft.ts";
import type { DraftFile } from "../src/lib/draft.ts";
import type { Closure, SportsEvent } from "../src/lib/schema.ts";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { nextState, type RadioState } from "./collect/live-status.ts";
import { NOTICE_SOURCES } from "./collect/notices.ts";
import { pushLive } from "./collect/push-live.ts";
import { makeRelay, relayIds, relaySchema, STATUS_FILE, type Relay } from "./collect/relay.ts";
import { runNotices, type Source } from "./collect/run-notices.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), STATE = path.join(root, ".cache/live-notices.json"), now = Date.now(), at = toIso(now), dry = process.argv.includes("--dry");
const before = (() => { try { return readJson<RadioState>(STATE); } catch { return null; } })(), done = (ok: boolean, message: string) => { if (!dry) writeJson(STATE, nextState(before, ok, message, at)); console.log(message); if (!ok) process.exitCode = 1; };
try {
  // 要抓哪些，看 GitHub 最近一次的紀錄；讀不到才用電腦上的舊紀錄
  const github = await fetch(STATUS_FILE, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? (r.json() as Promise<ClosureStatus>) : null)).catch(() => null) ?? readJson<ClosureStatus>(path.join(root, "data/status/closures.json"));
  const ids = new Set(relayIds(github?.sources ?? [])), all = keeper(path.join(root, "data")).all, mine = all<SportsEvent>("events"), events = [...mine, ...all<EventDraft>("drafts/events").map((d) => d.event)].filter((e) => !!e.venue.city && e.status === "scheduled"), drafts: DraftFile[] = [];
  if (!ids.size) done(true, "GitHub 都抓得到，不需要代抓");
  else {
    const r = await runNotices({ sources: NOTICE_SOURCES.filter((s) => ids.has(s.id)).map((s) => ({ ...s, draft: true })), http: new Fetcher({ cache: dry ? path.join(root, ".cache/collect") : null }), mine, events, closures: all<Closure>("closures"), before: undefined, today: todayOf(now), at, keep: (d) => drafts.push(d), leadsToo: true });
    for (const s of r.sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
    const ok = r.sources.filter((s) => s.ok).length, made = makeRelay(at, r.sources, r.leads, drafts), text = `草稿 ${made.file.drafts.length}、線索 ${made.file.leads.length}${made.dropped ? `，可能含個人資料而沒有送出 ${made.dropped}` : ""}`;
    if (dry) console.log(JSON.stringify(made.file, null, 1)); else if (!ok) throw new Error("所有網站都沒有抓到");
    else pushLive(root, (had) => {
      // 這次沒抓到的，留著上次成功的時間和內容
      let old: Relay | null = null; try { old = relaySchema.parse(JSON.parse(had["notices.json"] ?? "null")); } catch { /* 還沒有，或格式改了 */ }
      const lost = r.sources.filter((s) => !s.ok), kept: Source[] = r.sources.map((s) => { const t = old?.sources.find((x) => x.id === s.id)?.okAt; return s.ok || !t ? s : { ...s, okAt: t }; });
      const file = makeRelay(at, kept, [...r.leads, ...(old?.leads ?? []).filter((l) => lost.some((s) => s.name === l.from))], [...drafts, ...(old?.drafts ?? []).filter((d) => lost.some((s) => d.closure.id.includes(`-${s.id}-`)))]).file;
      return { "notices.json": JSON.stringify(file) + "\n" };
    }, `地方公告 ${at}`);
    if (!dry) done(true, `已送出 ${ok}／${r.sources.length} 個機關的公告：${text}`);
  }
} catch (e) { done(false, `沒有送出：${why(e)}`); }
