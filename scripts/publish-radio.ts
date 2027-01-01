// npm run live:once：抓警廣，整理成小檔案送到 GitHub 的 live-data 分支。Windows 排程和 Linux cron 都執行這一支。
// 警廣從 GitHub 和 Vercel 連不上，只能由台灣的電腦送。說明在 docs/live-radio.md。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FEED, RADIO } from "../src/lib/live-types.ts";
import { radioFeed } from "../src/lib/radio-feed.ts";
import { toIso } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { WEEKLY_GAP, type RadioState as State } from "./collect/live-status.ts";
import { checkBranch, LIVE_BRANCH } from "./collect/publish.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), STATE = path.join(root, ".cache/live-radio.json"), now = Date.now();
const before = ((): State | null => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")) as State; } catch { return null; } })();
const done = (ok: boolean, message: string) => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ pushedAt: ok ? toIso(now) : before?.pushedAt, last: toIso(now), message, ...(ok ? { failedAt: before?.failedAt, error: before?.error } : { failedAt: toIso(now), error: message }) } satisfies State, null, 2)); console.log(message); if (!ok) process.exitCode = 1; };
/** 不跳出登入視窗；沒有登入就直接失敗 */
const git = (args: string[], cwd: string) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 60_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } });
  if (r.status !== 0) throw new Error(`git ${args[0]} 失敗：${(r.stderr || r.error?.message || "").replace(/https?:\/\/[^@\s/]*@/g, "https://").trim().slice(0, 300)}`); return r.stdout.trim();
};
// --weekly：排程在週一和週二各叫一次，這幾天內已經送成功就略過
const weekly = process.argv.includes("--weekly"), gap = weekly ? WEEKLY_GAP : FEED.gapMs, age = before?.pushedAt ? now - Date.parse(before.pushedAt) : Infinity;
if (age >= 0 && age < gap) console.log(weekly ? "這週已經送過，這次略過。" : `${Math.round(age / 60_000)} 分鐘前才送過，至少隔 20 分鐘，這次略過。`);
else {
  let dir = "";
  try {
    // --file：用存好的測試資料驗證，只檢查不送出
    const at = process.argv.indexOf("--file"), raw = at > 0 ? fs.readFileSync(process.argv[at + 1]!, "utf8") : await new Fetcher({ cache: null, timeout: 30_000 }).text(RADIO.feed), feed = radioFeed(JSON.parse(raw), now);
    if (at > 0) console.log(JSON.stringify(feed, null, 1));
    else {
      // 在系統暫存資料夾另建一個只有這個檔案的 repo，不碰使用者正在編輯的檔案
      const remote = git(["remote", "get-url", "origin"], root); dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-radio-"));
      fs.writeFileSync(path.join(dir, "radio.json"), JSON.stringify(feed) + "\n");
      // Vercel 看的是這個分支自己的設定檔，少了它每次都會觸發部署
      fs.writeFileSync(path.join(dir, "vercel.json"), JSON.stringify({ git: { deploymentEnabled: false } }) + "\n");
      git(["init", "-q", "-b", LIVE_BRANCH], dir); git(["add", "radio.json", "vercel.json"], dir);
      git(["-c", "user.name=live-radio", "-c", "user.email=live-radio@users.noreply.github.com", "-c", "commit.gpgsign=false", "commit", "-q", "-m", `警廣即時通報 ${feed.fetchedAt}`], dir);
      git(["push", "-q", "--force", remote, checkBranch(`HEAD:refs/heads/${LIVE_BRANCH}`)], dir);
      done(true, `已送出 ${feed.items.length} 則通報，警廣最新一則 ${feed.dataAt}`);
    }
  } catch (e) { done(false, `沒有送出：${why(e)}`); } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
}
