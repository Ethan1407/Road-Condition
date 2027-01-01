// npm run live:status：用白話說明警廣轉送的排程有沒有安裝、上次成功和上次錯誤。只讀取，不會改動電腦。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { statusLines, type RadioState } from "./collect/live-status.ts";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../.cache/live-radio.json");
let state: RadioState | null = null; try { state = JSON.parse(fs.readFileSync(file, "utf8")) as RadioState; } catch { /* 還沒執行過 */ }
let installed: boolean | null = null;
if (process.platform === "win32") {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "if (Get-ScheduledTask -TaskName 'RoadClosureMap-LiveRadio' -ErrorAction SilentlyContinue) { 'yes' } else { 'no' }"], { encoding: "utf8", timeout: 30_000, windowsHide: true });
  installed = r.status === 0 ? r.stdout.includes("yes") : null;
}
console.log(statusLines(state, installed, Date.now()).join("\n"));
