// npm run collect:closures：從警廣開放資料找雙北桃園的施工與管制，寫成草稿；再用交通局公告標題列出可能漏掉的。
import fs from "node:fs";
import path from "node:path";
import { draftSchema, type DraftFile } from "../src/lib/draft.ts";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { addDays, toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { pbsDrafts, type PbsRow } from "./collect/pbs.ts";
import { articleBody, isLead, NOTICE_SOURCES, noticeDraft } from "./collect/notices.ts";

const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, "status/closures.json"), f = new Fetcher();
const files = (dir: string) => { const d = path.join(root, dir); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".json")).map((x) => path.join(d, x)) : []; };
const write = (file: string, v: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v, null, 1) + "\n"); };
const before: ClosureStatus | null = fs.existsSync(STATUS) ? (JSON.parse(fs.readFileSync(STATUS, "utf8")) as ClosureStatus) : null;
const status: ClosureStatus = { at, sources: [], skipped: {}, updates: [], leads: [] };
const part = async (id: string, name: string, run: () => Promise<number>) => { const old = before?.sources.find((s) => s.id === id)?.count ?? 0; try { const count = await run(); if (!count) throw new Error("抓到 0 筆，可能是格式改了"); status.sources.push({ id, name, enabled: true, ok: true, count }); } catch (e) { status.sources.push({ id, name, enabled: true, ok: false, count: old, error: why(e), fails: (before?.sources.find((s) => s.id === id)?.fails ?? 0) + 1 }); } };

let added = 0, kept = 0;
const KEY = /-((?:pbs|heo|nco)-[0-9a-z]+)(?:\.json)?$/, key = (x: string) => KEY.exec(x)?.[1], drafts = files("drafts/closures"), handled = new Set([...files("closures"), ...files("rejected/closures")].map(key));
const skip = (why: string) => { status.skipped[why] = (status.skipped[why] ?? 0) + 1; };
function keep(d: DraftFile) {
  const k = key(d.closure.id)!, old = drafts.find((x) => key(x) === k);
  // 使用者可能改過，所以既有草稿不覆蓋；內容變了就提醒
  if (old) { kept++; if ((JSON.parse(fs.readFileSync(old, "utf8")) as DraftFile).excerpt !== d.excerpt) status.updates.push({ id: path.basename(old, ".json"), title: d.closure.title }); return; }
  if (handled.has(k)) { kept++; return; }
  write(path.join(root, "drafts/closures", d.closure.id.slice(0, 4), `${d.closure.id}.json`), draftSchema.parse(d)); added++;
}
const leads: ClosureStatus["leads"] = [];
await Promise.all([
  part("pbs", "警廣即時路況", async () => {
    const rows = (JSON.parse(await f.text("https://rtr.pbs.gov.tw/NMP103_PbsWS/resources/roadData/opendata")) as { result: PbsRow[] }).result, r = pbsDrafts(rows, today, at);
    for (const [why, n] of Object.entries(r.skipped)) status.skipped[why] = (status.skipped[why] ?? 0) + n; r.drafts.forEach(keep); return rows.length;
  }),
  ...NOTICE_SOURCES.filter((s) => s.enabled).map((s) => part(s.id, s.name, async () => {
    const all = s.parse(await f.text(s.url), s.url), hits = all.filter((n) => n.date >= addDays(today, -60) && isLead(n));
    if (!s.draft) { leads.push(...hits.map((n) => ({ ...n, from: s.name }))); return all.length; }
    for (const n of hits.slice(0, 12)) {
      const first = noticeDraft(n, "", s, today, at); if ("skip" in first && first.skip !== "沒有封閉或管制") { skip(first.skip); continue; } // 標題就看得出不用收的，不去抓內文
      const d = noticeDraft(n, articleBody(await f.text(n.url)), s, today, at); if ("skip" in d) skip(d.skip); else keep(d);
    }
    return all.length;
  })),
]);
// 這次沒抓到的機關，保留上次的線索
const lost = new Set(status.sources.filter((s) => !s.ok).map((s) => s.name));
status.leads = [...leads, ...(before?.leads ?? []).filter((l) => l.from && lost.has(l.from))].sort((x, y) => y.date.localeCompare(x.date));
status.sources.sort((x, y) => (x.id === "pbs" ? -1 : y.id === "pbs" ? 1 : NOTICE_SOURCES.findIndex((s) => s.id === x.id) - NOTICE_SOURCES.findIndex((s) => s.id === y.id)));
status.updates.sort((x, y) => x.id.localeCompare(y.id));
write(STATUS, status);
for (const s of status.sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${added}、已有或已處理 ${kept}、來源有變動 ${status.updates.length}、線索 ${status.leads.length}。未收：`, status.skipped);
if (status.sources.every((s) => !s.ok)) process.exitCode = 1;
