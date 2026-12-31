// 把每個來源的結果寫到 GitHub Actions 的摘要頁，並決定這次算不算失敗。
import fs from "node:fs";
import type { TdxStatus } from "../src/lib/closure-status.ts";
import type { CollectStatus } from "../src/lib/event-draft.ts";
import { verdict } from "./collect/guard.ts";
const read = (n: string) => { try { return JSON.parse(fs.readFileSync(`data/status/${n}.json`, "utf8")) as Pick<CollectStatus, "at" | "sources">; } catch { return null; } };
const clean = (s: string) => s.replace(/[\r\n|<>%]/g, " "), out: string[] = []; let broken = false;
for (const [n, title] of [["events", "全台賽事"], ["closures", "機關公告"], ["tdx", "TDX 道路事件"]] as const) {
  const s = read(n); if (!s && n === "tdx") continue; // 還沒設定金鑰
  if (s && n === "tdx" && (s as TdxStatus).usage.calls + 7 > 800 && Date.now() - Date.parse(s.at) > 3600_000) { out.push(`## ${title}\n\n這個月的用量已達 800 次，下個月恢復`); continue; }
  if (!s) { broken = true; out.push(`## ${title}\n\n沒有狀態檔`); continue; }
  const stale = Date.now() - Date.parse(s.at) > 3600_000, v = verdict(s.sources); broken ||= stale || v.broken;
  out.push(`## ${title}\n\n${stale ? "**這次沒有更新，收集程式沒有跑完**\n\n" : ""}| 來源 | 結果 |\n|---|---|\n${s.sources.map((x) => `| ${clean(x.name)} | ${!x.enabled ? "已停用" : x.ok ? `${x.count} 筆` : `失敗（連續 ${x.fails ?? 1} 次）：${clean(x.error ?? "")}`} |`).join("\n")}`);
  for (const x of v.failed) console.log(`::warning title=${clean(x.name)}::${clean(x.error ?? "失敗")}`);
}
console.log(out.join("\n\n")); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join("\n\n") + "\n");
if (broken) process.exitCode = 1;
