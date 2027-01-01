// npm run live:once：抓警廣，整理成小檔案送到 GitHub 的 live-data 分支。Windows 排程和 Linux cron 都執行這一支。
// 警廣從 GitHub 和 Vercel 連不上，只能由台灣的電腦送。說明在 docs/live-radio.md。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FEED, RADIO } from "../src/lib/live-types.ts";
import { radioFeed } from "../src/lib/radio-feed.ts";
import { toIso } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { writeJson } from "./collect/keep.ts";
import { nextState, radioDue, type RadioState } from "./collect/live-status.ts";
import { pushLive } from "./collect/push-live.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), STATE = path.join(root, ".cache/live-radio.json"), now = Date.now();
const before = ((): RadioState | null => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")) as RadioState; } catch { return null; } })();
const done = (ok: boolean, message: string) => { writeJson(STATE, nextState(before, ok, message, toIso(now))); console.log(message); if (!ok) process.exitCode = 1; };
// --weekly：排程每天都會叫，這週已經送成功就略過
const age = before?.pushedAt ? now - Date.parse(before.pushedAt) : Infinity;
if (process.argv.includes("--weekly") && !radioDue(before?.pushedAt, now)) console.log("警廣這週已經送過，這次略過。");
else if (age >= 0 && age < FEED.gapMs) console.log(`${Math.round(age / 60_000)} 分鐘前才送過，至少隔 20 分鐘，這次略過。`);
else try {
  // --file：用存好的測試資料驗證，只檢查不送出
  const at = process.argv.indexOf("--file"), raw = at > 0 ? fs.readFileSync(process.argv[at + 1]!, "utf8") : await new Fetcher({ cache: null, timeout: 30_000 }).text(RADIO.feed), feed = radioFeed(JSON.parse(raw), now);
  if (at > 0) console.log(JSON.stringify(feed, null, 1));
  else { pushLive(root, () => ({ "radio.json": JSON.stringify(feed) + "\n" }), `警廣即時通報 ${feed.fetchedAt}`); done(true, `已送出 ${feed.items.length} 則通報，警廣最新一則 ${feed.dataAt}`); }
} catch (e) { done(false, `沒有送出：${why(e)}`); }
