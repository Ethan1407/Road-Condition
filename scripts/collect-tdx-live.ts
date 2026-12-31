// npm run collect:tdx-live：TDX 省道即時事件，警廣無法取得時的備援。GitHub 每 2 小時執行一次，計入每月用量；沒有金鑰時略過。
import path from "node:path";
import type { TdxStatus } from "../src/lib/closure-status.ts";
import { toIso } from "../src/lib/time.ts";
import { why } from "./collect/http.ts";
import { readJson, writeJson } from "./collect/keep.ts";
import { tdxClient } from "./collect/tdx-client.ts";
import { tdxLive } from "./collect/tdx-live.ts";
import { mayCall, usageOf } from "./collect/tdx.ts";

const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim(); if (!id || !secret) { console.log("沒有 TDX 金鑰，略過。"); process.exit(0); }
const root = process.env.REVIEW_ROOT ?? "data", STATUS = path.join(root, "status/tdx.json"), now = Date.now(), before = readJson<TdxStatus>(STATUS), usage = { ...usageOf(before?.usage, now) };
if (!mayCall(usage, 1)) { console.log(`TDX 這個月已用 ${usage.calls} 次，停止抓取。`); process.exit(0); }
try { const f = tdxLive(await tdxClient(id, secret, () => usage.calls++)("LiveEvent/Highway"), now); writeJson(path.join(root, "status/tdx-live.json"), f); console.log(`TDX 省道即時事件 ${f.items.length} 則，本月用量 ${usage.calls} 次`); }
catch (e) { console.error(`TDX 即時事件沒有抓到：${why(e)}`); process.exitCode = 1; }
// 失敗的查詢也算用量
writeJson(STATUS, { ...(before ?? { at: toIso(now), sources: [], skipped: {}, updates: [] }), usage } satisfies TdxStatus);
