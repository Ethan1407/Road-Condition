// npm run update：先取得 GitHub 上的最新草稿，再抓警廣和桃園市交通局，最後把文字對到地圖路線。警廣從 GitHub 連不上，所以只在使用者的電腦執行。
import { spawnSync } from "node:child_process";
import path from "node:path";
import { LAUNCH_DATE } from "../src/lib/config.ts";
import { addLog, type LogItem } from "../src/lib/live-log.ts";
import { readRadio } from "../src/lib/live-radio.ts";
import { nextPbs, type PbsStatus } from "../src/lib/pbs-status.ts";
import { toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher, why } from "./collect/http.ts";
import { keeper, readJson, writeJson } from "./collect/keep.ts";
import { pbsDrafts, type PbsRow } from "./collect/pbs.ts";

if (process.env.GITHUB_ACTIONS === "true") { console.error("警廣只在使用者的電腦上抓"); process.exit(1); }
if (process.argv.includes("--pull")) {
  // 只接受直接接上的更新；有衝突時 git 會原封不動停下來
  const r = spawnSync("git", ["pull", "--ff-only", "--quiet"], { encoding: "utf8", timeout: 60_000 });
  console.log(r.status === 0 ? "已取得 GitHub 上的最新草稿。" : `沒有取得 GitHub 上的最新草稿，你電腦上的資料沒有變動。可能是有還沒上傳的審核結果，或網路不通。\n${(r.stderr ?? "").trim()}`);
  if (r.status !== 0) process.exitCode = 2;
}
const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), at = toIso(now), STATUS = path.join(root, "status/pbs.json"), before = readJson<PbsStatus>(STATUS), { keep, out } = keeper(root);
try {
  const rows = (JSON.parse(await new Fetcher({ cache: null }).text("https://rtr.pbs.gov.tw/NMP103_PbsWS/resources/roadData/opendata")) as { result: PbsRow[] }).result; if (!rows?.length) throw new Error("抓到 0 筆，可能是格式改了");
  const r = pbsDrafts(rows, todayOf(now), at); r.drafts.forEach(keep);
  writeJson(STATUS, nextPbs(before, { at, count: rows.length, skipped: r.skipped, updates: out.updates }));
  if (LAUNCH_DATE) { const LOG = path.join(root, "status/live-radio.json"); try { writeJson(LOG, addLog(readJson<LogItem[]>(LOG) ?? [], readRadio({ result: rows }, now, true).items, LAUNCH_DATE)); } catch (e) { console.error(`坍方沒有記錄到：${why(e)}`); } }
  console.log(`警廣：讀到 ${rows.length} 筆，新增草稿 ${out.added}、已有或已處理 ${out.kept}、來源有變動 ${out.updates.length}。`);
} catch (e) { writeJson(STATUS, nextPbs(before, { at, error: why(e) })); console.error(`警廣沒有抓到：${why(e)}。原有的草稿都還在。`); process.exitCode = 1; }
if (process.argv.includes("--pull")) for (const a of [["scripts/collect-closures.ts", "--local"], ["scripts/match-routes.ts", "--write"]]) spawnSync(process.execPath, a, { stdio: "inherit" });
