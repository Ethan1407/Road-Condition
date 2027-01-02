// npm run collect:events：從各賽事網站收集全台賽事，寫成草稿等人審核。不會改動已核准的資料。
import fs from "node:fs";
import path from "node:path";
import { eventDraftSchema, type CollectStatus, type EventDraft } from "../src/lib/event-draft.ts";
import { HISTORY_START } from "../src/lib/config.ts";
import type { SportsEvent } from "../src/lib/schema.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { EVENT_SOURCES, type Raw } from "./collect/events.ts";
import { cleanEvent } from "./collect/guard.ts";
import { Fetcher, why } from "./collect/http.ts";
import { merge, same } from "./collect/merge.ts";

const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, "status/events.json");
const read = (dir: string) => { const d = path.join(root, dir); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).map((f) => ({ file: path.join(d, f), json: JSON.parse(fs.readFileSync(path.join(d, f), "utf8")) as unknown })) : []; };
const write = (file: string, v: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v, null, 1) + "\n"); };
const before: CollectStatus | null = fs.existsSync(STATUS) ? (JSON.parse(fs.readFileSync(STATUS, "utf8")) as CollectStatus) : null;

const f = new Fetcher(), raws: Raw[] = [], sources: CollectStatus["sources"] = [];
await Promise.all(EVENT_SOURCES.map(async (s) => {
  const old = before?.sources.find((x) => x.id === s.id)?.count ?? 0, base = { id: s.id, name: s.name, enabled: s.enabled };
  if (!s.enabled) { sources.push({ ...base, ok: false, count: 0 }); return; }
  try {
    const got = await s.load(f, today);
    if (!got.length) throw new Error(old ? `抓到 0 筆，但上次有 ${old} 筆，可能是網站改版` : "抓到 0 筆");
    raws.push(...got); sources.push({ ...base, ok: true, count: got.length });
  } catch (e) { sources.push({ ...base, ok: false, count: old, error: why(e), fails: (before?.sources.find((x) => x.id === s.id)?.fails ?? 0) + 1 }); }
}));
sources.sort((a, b) => EVENT_SOURCES.findIndex((s) => s.id === a.id) - EVENT_SOURCES.findIndex((s) => s.id === b.id));

const approved = read("events").map((x) => x.json as SportsEvent), rejected = read("rejected/events").map((x) => (x.json as EventDraft).event), drafts = read("drafts/events").map((x) => ({ file: x.file, d: eventDraftSchema.parse(x.json) }));
const flat = (e: SportsEvent) => ({ name: e.name, startDate: e.startDate, endDate: e.endDate, city: e.venue.city, url: e.registration.url ?? e.officialUrl });
const merged = merge(raws.filter((r) => r.startDate && (r.endDate ?? r.startDate) >= HISTORY_START), Object.fromEntries(EVENT_SOURCES.map((s) => [s.name, s.trust])), at);
const updates: CollectStatus["updates"] = []; let added = 0, changed = 0, known = 0; const ids = new Set(drafts.map((x) => x.d.event.id));
const seen = new Set<string>();
for (const { draft } of merged) {
  draft.event = cleanEvent(draft.event);
  const e = draft.event, hit = (x: SportsEvent) => same(flat(x), flat(e));
  const a = approved.find(hit); if (a) { known++; if (a.startDate !== e.startDate && !(a.startDate >= e.startDate && a.startDate <= (e.endDate ?? e.startDate))) updates.push({ id: a.id, name: a.name, text: `來源日期是 ${e.startDate}` }); continue; }
  if (rejected.some(hit)) { known++; continue; }
  const old = drafts.find((x) => x.d.event.id === e.id) ?? drafts.find((x) => hit(x.d.event));
  if (!old) { if (ids.has(e.id)) continue; ids.add(e.id); write(path.join(root, "drafts/events", e.id.slice(0, 4), `${e.id}.json`), eventDraftSchema.parse(draft)); added++; continue; }
  seen.add(old.d.event.id); if (old.d.edited) continue;
  const next = eventDraftSchema.parse({ ...draft, event: { ...e, id: old.d.event.id } }), plain = (d: EventDraft) => JSON.stringify({ ...d, event: { ...d.event, sources: d.event.sources.map((s) => s.name + s.url) } });
  if (plain(next) !== plain(old.d)) { write(old.file, eventDraftSchema.parse(next)); changed++; } // 只有抓取時間不同就不改檔案
}
// 已核准但日期對不上的：同名、45 天內
for (const a of approved) for (const { draft: { event: e } } of merged) if (a.name === e.name && a.startDate !== e.startDate && a.startDate.slice(0, 4) === e.startDate.slice(0, 4) && !updates.some((u) => u.id === a.id)) updates.push({ id: a.id, name: a.name, text: `${e.sources[0]!.name}的日期是 ${e.startDate}` });
const fine = new Set(sources.filter((s) => s.ok && s.enabled).map((s) => s.name));
const gone = drafts.map((x) => x.d.event).filter((e) => e.startDate > today && !seen.has(e.id) && e.sources.every((s) => fine.has(s.name)) && ![...approved, ...rejected].some((a) => same(flat(a), flat(e)))).map((e) => ({ id: e.id, name: e.name }));
const status: CollectStatus = { at, sources, found: merged.length, onlyOne: merged.filter((m) => m.draft.event.sources.length === 1).length, undated: raws.filter((r) => !r.startDate).map((r) => ({ name: r.name, url: r.url ?? r.page })), updates, gone };
write(STATUS, status);
for (const s of sources) console.log(s.enabled ? `${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}` : `停用　${s.name}`);
const up = merged.filter((m) => (m.draft.event.endDate ?? m.draft.event.startDate) >= today).length;
console.log(`合併後 ${merged.length} 場（未來 ${up}、過去 ${merged.length - up}）；只出現在一個來源的 ${status.onlyOne} 場。新增草稿 ${added}、更新草稿 ${changed}、已處理過 ${known}。`);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
