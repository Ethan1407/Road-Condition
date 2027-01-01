// 把檔案送到 live-data 分支。分支永遠只有一個 commit；這次沒有更新的檔案從遠端帶過來，警廣和地方公告才不會互相蓋掉。
// 在系統暫存資料夾另建 repo，不碰使用者正在編輯的檔案。用的是電腦上既有的 git 登入，不跳出登入視窗。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkBranch, LIVE_BRANCH } from "./publish.ts";

export const LIVE_FILES = ["radio.json", "notices.json"] as const;
type Name = (typeof LIVE_FILES)[number];
const run = (args: string[], cwd: string) => spawnSync("git", args, { cwd, encoding: "utf8", timeout: 60_000, windowsHide: true, maxBuffer: 20_000_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } });
const git = (args: string[], cwd: string) => { const r = run(args, cwd); if (r.status !== 0) throw new Error(`git ${args[0]} 失敗：${(r.stderr || r.error?.message || "").replace(/https?:\/\/[^@\s/]*@/g, "https://").trim().slice(0, 300)}`); return r.stdout; };
/** make 收到目前在分支上的內容，回傳要更新的檔案 */
export function pushLive(root: string, make: (now: Partial<Record<Name, string>>) => Partial<Record<Name, string>>, message: string): void {
  const remote = git(["remote", "get-url", "origin"], root).trim(), ref = `refs/heads/${LIVE_BRANCH}`;
  for (let tries = 0; ; tries++) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-data-"));
    try {
      git(["init", "-q", "-b", LIVE_BRANCH], dir); const sha = git(["ls-remote", remote, ref], dir).split(/\s/)[0]!, now: Partial<Record<Name, string>> = {};
      if (sha) { git(["fetch", "-q", "--depth", "1", remote, ref], dir); const have = git(["ls-tree", "--name-only", "FETCH_HEAD"], dir).split("\n"); for (const f of LIVE_FILES) if (have.includes(f)) now[f] = git(["show", `FETCH_HEAD:${f}`], dir); }
      const all = { ...now, ...make(now) }; for (const f of LIVE_FILES) if (all[f] !== undefined) fs.writeFileSync(path.join(dir, f), all[f]);
      // Vercel 看的是這個分支自己的設定檔，少了它每次都會觸發部署
      fs.writeFileSync(path.join(dir, "vercel.json"), JSON.stringify({ git: { deploymentEnabled: false } }) + "\n"); git(["add", "-A"], dir);
      git(["-c", "user.name=live-data", "-c", "user.email=live-data@users.noreply.github.com", "-c", "commit.gpgsign=false", "commit", "-q", "-m", message], dir);
      // 只有分支還是剛才讀到的樣子才蓋過去；有人搶先更新就重讀一次
      const r = run(["push", "-q", `--force-with-lease=${ref}:${sha}`, remote, checkBranch(`HEAD:${ref}`)], dir); if (r.status === 0) return;
      if (tries >= 1 || !/stale info|rejected/.test(r.stderr)) throw new Error(`git push 失敗：${r.stderr.replace(/https?:\/\/[^@\s/]*@/g, "https://").trim().slice(0, 300)}`);
    } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
  }
}
