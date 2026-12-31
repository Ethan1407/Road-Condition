// npm run collect:missing：重查缺資料的活動。賽前 60 天起每週一次，14 天起每天一次。
// 只讀活動自己的官網和來源頁，找到的時間、距離寫成線索放在 data/status/missing.json，不會直接改活動。
import fs from "node:fs";
import path from "node:path";
import { extract } from "../src/lib/extract.ts";
import { FIELDS, isDue, isUpcoming, missingList, missingOf, type MissingStatus } from "../src/lib/missing.ts";
import { canRead } from "../src/lib/no-read.ts";
import type { SportsEvent } from "../src/lib/schema.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { pageText, pagesOf } from "./collect/recheck.ts";

const root = process.env.REVIEW_ROOT ?? "data", file = path.join(root, "status/missing.json"), now = Date.now(), today = todayOf(now), at = toIso(now), MAX = 25;
const dir = path.join(root, "events"), events = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as SportsEvent);
const old: MissingStatus | null = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as MissingStatus) : null, before = new Map(old?.events.map((x) => [x.id, x]));
const due = missingList(events, today).map((g) => g.event).filter((e) => isDue(e, today, before.get(e.id)?.checkedAt)).sort((a, b) => (before.get(a.id)?.checkedAt ?? "").localeCompare(before.get(b.id)?.checkedAt ?? "") || a.startDate.localeCompare(b.startDate)).slice(0, MAX);
const f = new Fetcher({ timeout: 15_000 });
const done = await Promise.all(due.map(async (e): Promise<MissingStatus["events"][number]> => {
  const urls = pagesOf(e, events).filter(canRead), need = missingOf(e), found: NonNullable<MissingStatus["events"][number]["found"]> = []; let error: string | undefined;
  for (const url of urls) try {
    const x = extract(pageText(await f.text(url)));
    // 頁面只提到別的年份時，多半是往年的簡章
    if (x.years.length && !x.years.includes(Number(e.startDate.slice(0, 4)))) continue;
    if (need.includes("startTime") && x.start) found.push({ field: "startTime", text: x.start, url });
    if (need.includes("distances") && x.distances.length) found.push({ field: "distances", text: x.distances.slice(0, 8).join("、"), url });
  } catch (err) { error = why(err); }
  return { id: e.id, checkedAt: at, pages: urls.length, ...(error ? { error } : {}), ...(found.length ? { found } : {}) };
}));
const fresh = new Map(done.map((x) => [x.id, x])), open = new Set(events.filter((e) => isUpcoming(e, today) && missingOf(e).length).map((e) => e.id));
const all = [...new Map([...before, ...fresh]).values()].filter((x) => open.has(x.id)).sort((a, b) => a.id.localeCompare(b.id)); // 補齊或結束的就移除
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ at, events: all } satisfies MissingStatus, null, 1) + "\n");
console.log(`重查 ${done.length} 場缺資料的活動，${done.filter((x) => x.found).length} 場找到線索，${done.filter((x) => x.error).length} 場有網頁讀不到。欄位：${Object.values(FIELDS).join("、")}`);
