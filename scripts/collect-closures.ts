// npm run collect:closures：機關公告。水利處、新工處的施工封閉寫成草稿，其他列成可能漏掉的線索。GitHub 每天執行。
import path from "node:path";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { addDays, toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { articleBody, isLead, NOTICE_SOURCES, noticeDraft } from "./collect/notices.ts";

const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, "status/closures.json"), f = new Fetcher();
const before = readJson<ClosureStatus>(STATUS), { keep, out } = keeper(root), leads: ClosureStatus["leads"] = [], skipped: Record<string, number> = {};
const skip = (w: string) => { skipped[w] = (skipped[w] ?? 0) + 1; };
const sources = await Promise.all(NOTICE_SOURCES.map(async (s): Promise<ClosureStatus["sources"][number]> => {
  const old = before?.sources.find((x) => x.id === s.id), base = { id: s.id, name: s.name, enabled: s.enabled };
  if (!s.enabled) return { ...base, ok: true, count: 0 };
  try {
    const all = s.parse(await f.text(s.url), s.url), hits = all.filter((n) => n.date >= addDays(today, -60) && isLead(n)); if (!all.length) throw new Error("抓到 0 筆，可能是格式改了");
    if (!s.draft) leads.push(...hits.map((n) => ({ ...n, from: s.name })));
    else for (const n of hits.slice(0, 12)) {
      const first = noticeDraft(n, "", s, today, at); if ("skip" in first && first.skip !== "沒有封閉或管制") { skip(first.skip); continue; } // 標題就看得出不用收的，不去抓內文
      const d = noticeDraft(n, articleBody(await f.text(n.url)), s, today, at); if ("skip" in d) skip(d.skip); else keep(d);
    }
    return { ...base, ok: true, count: all.length };
  } catch (e) { return { ...base, ok: false, count: old?.count ?? 0, error: why(e), fails: (old?.fails ?? 0) + 1 }; }
}));
// 這次沒抓到的機關，保留上次的線索
const lost = new Set(sources.filter((s) => !s.ok).map((s) => s.name));
const status: ClosureStatus = { at, sources, skipped, updates: out.updates.sort((x, y) => x.id.localeCompare(y.id)), leads: [...leads, ...(before?.leads ?? []).filter((l) => l.from && lost.has(l.from))].sort((x, y) => y.date.localeCompare(x.date)) };
writeJson(STATUS, status);
for (const s of sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}、線索 ${status.leads.length}。未收：`, skipped);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
