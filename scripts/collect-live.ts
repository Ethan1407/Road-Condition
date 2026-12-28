// 記錄省道封閉的開始和結束時間。示警平台會保留幾天內的示警，所以每天抓一次就夠。還沒上線（LAUNCH_DATE 是 null）時不執行。
import path from "node:path";
import { LAUNCH_DATE } from "../src/lib/config.ts";
import { addLog, type LogItem } from "../src/lib/live-log.ts";
import { LIVE } from "../src/lib/live-types.ts";
import { readFeed } from "../src/lib/live.ts";
import { Fetcher, why } from "./collect/http.ts";
import { readJson, writeJson } from "./collect/keep.ts";

if (!LAUNCH_DATE) { console.log("還沒上線，不記錄省道封閉"); process.exit(0); }
const FILE = path.join(process.env.REVIEW_ROOT ?? "data", "status/live-roads.json");
try {
  // 不用抓取工具的 6 小時暫存，否則會讀到舊資料。來源偶爾回不完整的內容，和網站一樣隔 3 秒再試一次
  const http = new Fetcher({ cache: null }), read = async () => readFeed(JSON.parse(await http.text(LIVE.feed)), Date.now(), true);
  const { items } = await read().catch(async () => { await new Promise((r) => setTimeout(r, LIVE.gapMs)); return read(); }), log = addLog(readJson<LogItem[]>(FILE) ?? [], items.filter((i) => i.ours), LAUNCH_DATE);
  writeJson(FILE, log); console.log(`省道封閉紀錄 ${log.length} 筆`);
} catch (e) { console.error(`省道封閉沒有記錄到：${why(e)}`); process.exitCode = 1; }
