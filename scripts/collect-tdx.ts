// npm run collect:tdx：TDX 預告性道路事件。只能排程抓，一天 5 次請求；每月用到 800 次就停。沒有金鑰時略過。
import path from "node:path";
import type { TdxStatus } from "../src/lib/closure-status.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { USER_AGENT, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { mayCall, TDX, TDX_SOURCES, tdxDraft, usageOf, type TdxEvent } from "./collect/tdx.ts";

const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim(); if (!id || !secret) { console.log("沒有 TDX 金鑰，略過。"); process.exit(0); }
const root = process.env.REVIEW_ROOT ?? "data", STATUS = path.join(root, "status/tdx.json"), now = Date.now(), at = toIso(now), before = readJson<TdxStatus>(STATUS), usage = { ...usageOf(before?.usage, now) }, skipped: Record<string, number> = {}, { keep, out } = keeper(root);
if (!mayCall(usage, TDX_SOURCES.length + 1)) { console.log(`TDX 這個月已用 ${usage.calls} 次，達到上限的 80%，停止抓取。`); console.log("::warning title=TDX 用量::已達每月上限的 80%，下個月恢復"); process.exit(0); }
/** 錯誤訊息只放狀態碼，不放網站回應，避免帶出金鑰 */
const call = async (url: string, init: RequestInit) => { usage.calls++; const r = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(40_000) }); if (!r.ok) throw new Error([400, 401, 403].includes(r.status) ? `TDX 拒絕（${r.status}），請確認金鑰` : r.status === 429 ? "TDX 說用量超過限制（429）" : `TDX 回應 ${r.status}`); return (await r.json()) as unknown; };
let token = "", failed = ""; try { token = ((await call(`${TDX}/auth/realms/TDXConnect/protocol/openid-connect/token`, { method: "POST", headers: { "user-agent": USER_AGENT, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }) })) as { access_token?: string }).access_token ?? ""; if (!token) throw new Error("TDX 沒有給通行碼"); } catch (e) { failed = why(e); }
const sources: TdxStatus["sources"] = [];
for (const s of TDX_SOURCES) {
  const old = before?.sources.find((x) => x.id === s.id), base = { id: s.id, name: s.name, enabled: true };
  try {
    if (failed) throw new Error(failed); await new Promise((r) => setTimeout(r, 3000));
    const items = ((await call(`${TDX}/api/basic/v1/Traffic/RoadEvent/Event/${s.path}?%24format=JSON`, { headers: { "user-agent": USER_AGENT, authorization: `Bearer ${token}`, accept: "application/json" } })) as { Items?: TdxEvent[] }).Items; if (!Array.isArray(items)) throw new Error("格式改了，找不到事件清單");
    for (const e of items) { const d = tdxDraft(e, s, todayOf(now), at); if ("skip" in d) skipped[d.skip] = (skipped[d.skip] ?? 0) + 1; else keep(d); }
    sources.push({ ...base, ok: true, count: items.length }); // 沒有預告事件時本來就會是 0 筆
  } catch (e) { sources.push({ ...base, ok: false, count: old?.count ?? 0, error: why(e), fails: (old?.fails ?? 0) + 1 }); }
}
writeJson(STATUS, { at, sources, skipped, updates: out.updates, usage } satisfies TdxStatus);
for (const s of sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}。本月用量 ${usage.calls} 次。未收：`, skipped);
if (sources.every((s) => !s.ok)) process.exitCode = 1;
