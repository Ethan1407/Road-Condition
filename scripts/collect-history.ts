// npm run collect:history：補抓 HISTORY_START 之後的過去公告，做成草稿。只在使用者的電腦上、同意後才執行。
// 先只印出結果；加 --write 才寫入草稿。
import path from "node:path";
import { HISTORY_START } from "../src/lib/config.ts";
import { firstDate, similarTo, type DraftFile } from "../src/lib/draft.ts";
import type { Closure } from "../src/lib/schema.ts";
import { ReviewStore } from "../src/lib/review-store.ts";
import { addDays, toIso } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper } from "./collect/keep.ts";
import { articleBody, isLead, isReopen, NOTICE_SOURCES, ntpcBody, noticeDraft, type Notice } from "./collect/notices.ts";

if (process.env.GITHUB_ACTIONS === "true") { console.error("歷史補抓不在 GitHub 上執行"); process.exit(1); }
const root = process.env.REVIEW_ROOT ?? "data", FROM = addDays(HISTORY_START, -31), at = toIso(Date.now()), f = new Fetcher(), { keep, out } = keeper(path.join(root)), approved: Closure[] = new ReviewStore(root).list().approved, skipped: string[] = [], made: DraftFile[] = [];
await Promise.all(NOTICE_SOURCES.filter((s) => ["heo", "nco", "td", "ntpw"].includes(s.id)).map(async (s) => {
  try {
    const all: Notice[] = [];
    for (let p = 1; p <= 28; p++) { const got = s.parse(await f.text(p === 1 ? s.url : `${s.url}&page=${p}&PageSize=20`), s.url), fresh = got.filter((n) => !all.some((x) => x.url === n.url)); all.push(...fresh); if (!fresh.length || got.every((n) => n.date < FROM) || s.id === "ntpw") break; }
    for (const n of all.filter((x) => x.date >= FROM && isLead(x))) {
      const no = (w: string) => skipped.push(`${n.date} ${s.name}：${n.title.slice(0, 40)}（${w}）`);
      if (isReopen(n)) { no("是解除管制"); continue; }
      const first = noticeDraft(n, "", s, HISTORY_START, at); if ("skip" in first && first.skip !== "沒有封閉或管制") { no(first.skip); continue; }
      const h = await f.text(n.url), d = noticeDraft(n, articleBody(h) || ntpcBody(h), s, HISTORY_START, at); if ("skip" in d) { no(d.skip); continue; }
      // 最近發布又還沒確定結束的，已經在每天收集的線索裡
      const end = d.closure.windows.at(-1)?.end; if (n.date >= addDays(at.slice(0, 10), -10) && !(end && end < at)) { no("近期公告，由每天的收集處理"); continue; }
      const dup = similarTo(d, approved)[0]; if (dup) { no(`和已核准的「${dup.title}」重複`); continue; }
      made.push(d);
    }
  } catch (e) { console.error(`${s.name} 中斷：${why(e)}`); process.exitCode = 1; }
}));
if (process.argv.includes("--write")) made.forEach(keep);
for (const d of made.sort((a, b) => a.closure.id.localeCompare(b.closure.id))) { const c = d.closure, w = c.windows; console.log(`# ${c.id.slice(0, 10)} ${c.sources[0]!.name}｜${c.title}｜${c.category} ${c.severity}｜${w.length ? `${w.length} 段 ${firstDate(d)} ${w[0]!.start.slice(11, 16)} → ${w.at(-1)!.end.slice(5, 16)}` : d.issues[0]}`); if (process.argv.includes("--text")) console.log(`    ${d.excerpt!.split("\n").slice(1).join(" ").slice(0, 330)}`); }
console.log(`\n可做成草稿 ${made.length} 筆${process.argv.includes("--write") ? `，新增 ${out.added}、已有或已處理 ${out.kept}` : "（還沒寫入）"}。不收：\n${skipped.join("\n")}`);
