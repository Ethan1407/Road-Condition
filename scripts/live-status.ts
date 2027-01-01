// npm run live:status：用白話說明警廣轉送的排程有沒有安裝、上次成功和上次錯誤。只讀取，不會改動電腦。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { noticeLines, statusLines, type RadioState } from "./collect/live-status.ts";

const read = (name: string): RadioState | null => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../.cache", name), "utf8")) as RadioState; } catch { return null; /* 還沒執行過 */ } };
let installed: boolean | null = null, old = false;
if (process.platform === "win32") {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "$t = Get-ScheduledTask -TaskName 'RoadClosureMap-LiveRadio' -ErrorAction SilentlyContinue; if (!$t) { 'no' } elseif ($t.Actions[0].Arguments -match 'live-run') { 'yes' } else { 'old' }"], { encoding: "utf8", timeout: 30_000, windowsHide: true });
  installed = r.status === 0 ? !r.stdout.includes("no") : null; old = r.stdout.includes("old");
}
const now = Date.now(); console.log([...statusLines(read("live-radio.json"), installed, now), ...noticeLines(read("live-notices.json"), installed, now)].join("\n"));
if (old) console.log("\n排程是舊版，還不包含每天的地方公告。請再執行一次 npm run live:install，不用先移除。");
