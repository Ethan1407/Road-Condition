// npm run check:site：檢查正式網站。失敗時等 15 分鐘再查一次，兩次都失敗才算失敗，GitHub 才會寄信。
// 加 --once 只查一次。只讀 5 個網址，不做壓力測試。
import fs from "node:fs";
import { SITE_URL } from "../src/lib/config.ts";
import { problems, type Got } from "../src/lib/site-check.ts";
const base = process.env.CHECK_URL ?? SITE_URL, once = process.argv.includes("--once"), WAIT = 15 * 60_000;
const get = async (path: string): Promise<Got> => { try { const r = await fetch(base + path, { headers: { "user-agent": "site-check" }, signal: AbortSignal.timeout(20_000) }); return { status: r.status, body: await r.text() }; } catch (e) { return { status: 0, body: "", error: e instanceof Error ? e.name : "錯誤" }; } };
const run = async () => { const [home, live, index, soon, status] = await Promise.all(["/", "/api/live", "/data/index.json", "/data/closures/soon.json", "/api/status"].map(get)); return problems({ home: home!, live: live!, index: index!, soon: soon!, status: status! }, Date.now()); };
let bad = await run();
if (bad.length && !once) { console.log(`第一次檢查有問題，15 分鐘後再查一次：\n${bad.join("\n")}`); await new Promise((r) => setTimeout(r, WAIT)); bad = await run(); }
const text = bad.length ? `網站有問題，處理方式見 docs/operations.md\n${bad.map((b) => `- ${b}`).join("\n")}` : "網站正常";
console.log(text); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
if (bad.length) process.exitCode = 1;
