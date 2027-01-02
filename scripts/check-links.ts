// npm run links：檢查還沒結束的封路和活動，網址還打不打得開。每週一次。
// 只查允許讀取的網站，同站隔 3 秒。失效的寫進 data/status/links.json 給人看，不改資料，也不讓流程失敗。
import fs from "node:fs";
import { loadDataset } from "../src/lib/dataset.ts";
import { linkTargets, looksGone, mergeLinks, staleClosures, type LinkStatus } from "../src/lib/link-check.ts";
import { canRead } from "../src/lib/no-read.ts";
import { toIso } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";

const FILE = "data/status/links.json", now = Date.now(), { closures, events } = loadDataset("data", { drafts: false });
const before = fs.existsSync(FILE) ? (JSON.parse(fs.readFileSync(FILE, "utf8")) as LinkStatus) : null, targets = linkTargets(closures, events, now).filter((t) => canRead(t.url));
const f = new Fetcher({ timeout: 20_000 }), bad: { target: (typeof targets)[number]; reason: string }[] = []; let checked = 0;
await Promise.all(targets.map(async (target) => {
  try { const text = await f.text(target.url); checked++; if (looksGone(text)) bad.push({ target, reason: "網頁寫找不到" }); }
  catch (e) { const reason = why(e); if (reason !== "robots.txt 不允許") { checked++; bad.push({ target, reason }); } }
}));
const status = mergeLinks(before, toIso(now), checked, bad); fs.writeFileSync(FILE, JSON.stringify(status, null, 1) + "\n");
const clean = (s: string) => s.replace(/[\r\n|<>%]/g, " "), gone = status.links.filter((l) => l.state === "gone"), later = status.links.length - gone.length, stale = staleClosures(closures, now);
const out = [`## 連結檢查`, `查了 ${checked} 個網址，${gone.length} 個失效，${later} 個這次讀不到（可能是暫時的，或從國外連不上）。`, ...(gone.length ? [`| 失效的網址 | 用在哪裡 | 從什麼時候 |\n|---|---|---|\n${gone.map((l) => `| ${clean(l.url)} | ${clean(l.items.map((i) => i.title).join("、"))} | ${l.since.slice(0, 10)} |`).join("\n")}`] : []), `## 超過 90 天沒有重新確認`, stale.length ? stale.map((c) => `- ${clean(c.title)}（${c.verifiedAt!.slice(0, 10)}）`).join("\n") : "沒有"].join("\n\n");
console.log(out); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + "\n");
