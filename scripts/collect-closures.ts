// npm run collect:closures：從警廣開放資料找雙北桃園的施工與管制，寫成草稿；再用交通局公告標題列出可能漏掉的。
import fs from "node:fs";
import path from "node:path";
import { draftSchema, type DraftFile } from "../src/lib/draft.ts";
import type { ClosureStatus } from "../src/lib/review-store.ts";
import { addDays, toIso, today as todayOf } from "../src/lib/time.ts";
import { Fetcher } from "./collect/http.ts";
import { pbsDrafts, type PbsRow } from "./collect/pbs.ts";
import { parseNotices } from "./collect/notices.ts";

const root = process.env.REVIEW_ROOT ?? "data", now = Date.now(), today = todayOf(now), at = toIso(now), STATUS = path.join(root, "status/closures.json"), f = new Fetcher();
const files = (dir: string) => { const d = path.join(root, dir); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".json")).map((x) => path.join(d, x)) : []; };
const write = (file: string, v: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v, null, 1) + "\n"); };
const before: ClosureStatus | null = fs.existsSync(STATUS) ? (JSON.parse(fs.readFileSync(STATUS, "utf8")) as ClosureStatus) : null;
const status: ClosureStatus = { at, sources: [], skipped: {}, updates: [], leads: before?.leads ?? [] };
const part = async (id: string, name: string, run: () => Promise<number>) => { const old = before?.sources.find((s) => s.id === id)?.count ?? 0; try { const count = await run(); if (!count) throw new Error("抓到 0 筆，可能是格式改了"); status.sources.push({ id, name, enabled: true, ok: true, count }); } catch (e) { status.sources.push({ id, name, enabled: true, ok: false, count: old, error: (e as Error).message, fails: (before?.sources.find((s) => s.id === id)?.fails ?? 0) + 1 }); } };

let added = 0, kept = 0;
await Promise.all([
  part("pbs", "警廣即時路況", async () => {
    const rows = (JSON.parse(await f.text("https://rtr.pbs.gov.tw/NMP103_PbsWS/resources/roadData/opendata")) as { result: PbsRow[] }).result, r = pbsDrafts(rows, today, at); status.skipped = r.skipped;
    const key = (x: string) => /-pbs-(\d+)\.json$/.exec(x)?.[1], drafts = files("drafts/closures"), handled = new Set([...files("closures"), ...files("rejected/closures")].map(key));
    for (const d of r.drafts) {
      const uid = /-pbs-(\d+)$/.exec(d.closure.id)![1]!, old = drafts.find((x) => key(x) === uid);
      // 使用者可能改過，所以既有草稿不覆蓋；內容變了就提醒
      if (old) { kept++; if ((JSON.parse(fs.readFileSync(old, "utf8")) as DraftFile).excerpt !== d.excerpt) status.updates.push({ id: path.basename(old, ".json"), title: d.closure.title }); continue; }
      if (handled.has(uid)) { kept++; continue; }
      write(path.join(root, "drafts/closures", d.closure.id.slice(0, 4), `${d.closure.id}.json`), draftSchema.parse(d)); added++;
    }
    return rows.length;
  }),
  part("dot", "臺北市交通局公告標題", async () => {
    const all = parseNotices(await f.text("https://dot.gov.taipei/News.aspx?n=C41A7FC0570A20B3&sms=72544237BBE4C5F6"));
    status.leads = all.filter((n) => n.date >= addDays(today, -60) && /管制|改道|封閉|施工|升旗|路跑/.test(n.title)); return all.length;
  }),
]);
write(STATUS, status);
for (const s of status.sources) console.log(`${s.ok ? "成功" : "失敗"}　${s.name}　${s.ok ? `${s.count} 筆` : s.error}`);
console.log(`新增封路草稿 ${added}、已有或已處理 ${kept}、來源有變動 ${status.updates.length}、線索 ${status.leads.length}。未收：`, status.skipped);
if (status.sources.every((s) => !s.ok)) process.exitCode = 1;
