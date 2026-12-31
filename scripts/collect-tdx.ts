// npm run collect:tdx：TDX 預告性道路事件。只能排程抓，每個來源隔天一次；每月用到 800 次就停。沒有金鑰時略過。
import path from "node:path";
import type { TdxStatus } from "../src/lib/closure-status.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { mayCall, TDX_SOURCES, tdxDraft, tdxToday, usageOf, type TdxEvent } from "./collect/tdx.ts";
import { tdxClient } from "./collect/tdx-client.ts";

const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim(); if (!id || !secret) { console.log("沒有 TDX 金鑰，略過。"); process.exit(0); }
const root = process.env.REVIEW_ROOT ?? "data", STATUS = path.join(root, "status/tdx.json"), now = Date.now(), at = toIso(now), before = readJson<TdxStatus>(STATUS), usage = { ...usageOf(before?.usage, now) }, skipped: Record<string, number> = {}, { keep, out } = keeper(root), due = tdxToday(todayOf(now));
if (!mayCall(usage, due.length)) { console.log(`TDX 這個月已用 ${usage.calls} 次，達到上限的 80%，停止抓取。`); console.log("::warning title=TDX 用量::已達每月上限的 80%，下個月恢復"); process.exit(0); }
const get = tdxClient(id, secret, () => usage.calls++);
const sources: TdxStatus["sources"] = [];
for (const s of TDX_SOURCES) {
  const old = before?.sources.find((x) => x.id === s.id), base = { id: s.id, name: s.name, enabled: true };
  if (!due.includes(s)) { if (old) sources.push(old); continue; } // 今天沒輪到，保留上次的結果
  try {
    await new Promise((r) => setTimeout(r, 3000)); const items = (await get(`Event/${s.path}`) as { Items?: TdxEvent[] }).Items; if (!Array.isArray(items)) throw new Error("格式改了，找不到事件清單");
    for (const e of items) { const d = tdxDraft(e, s, todayOf(now), at); if ("skip" in d) skipped[d.skip] = (skipped[d.skip] ?? 0) + 1; else keep(d); }
    sources.push({ ...base, ok: true, count: items.length }); // 沒有預告事件時本來就會是 0 筆
  } catch (e) { sources.push({ ...base, ok: false, count: old?.count ?? 0, error: why(e), fails: (old?.fails ?? 0) + 1 }); }
}
writeJson(STATUS, { at, sources, skipped, updates: out.updates, usage } satisfies TdxStatus);
for (const s of sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}。本月用量 ${usage.calls} 次。未收：`, skipped);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
