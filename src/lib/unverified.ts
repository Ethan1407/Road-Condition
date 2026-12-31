// 「未確認」自動公開：封路前一天還沒審核的政府公告。只在伺服器端與腳本使用。
import fs from "node:fs";
import path from "node:path";
import { draftSchema, dueSoon, inspect, similarTo, toClosure, type DraftFile } from "./draft.ts";
import { allTimes } from "./closures.ts";
import { closureSchema, type Closure } from "./schema.ts";
import { ms, today as todayOf } from "./time.ts";

const lastEnd = (c: Pick<Closure, "windows" | "segments" | "daily">) => { const t = allTimes(c); return Math.max(...t.windows.map((w) => ms(w.end)), ...t.rules.map((r) => (r.until ? ms(`${r.until}T23:59:59+08:00`) : Infinity))); };
/** 回傳不能自動公開的原因；空陣列代表可以 */
export function whyNot(d: DraftFile, o: { now: number; approved: Closure[]; rejected: ReadonlySet<string> }): string[] {
  const today = todayOf(o.now), c = d.closure, r: string[] = [];
  if (o.rejected.has(c.id)) return ["已經退回過"];
  if (o.approved.some((x) => x.id === c.id)) return ["已經核准"];
  if (c.basis !== "government" || c.status !== "confirmed") r.push("不是政府正式公告");
  r.push(...inspect(d, { today }).blocking);
  if (r.length) return r;
  if (!dueSoon(d, today)) r.push("還沒到前一天");
  if (lastEnd(c as Closure) <= o.now) r.push("已經結束");
  if (c.segments.some((s) => s.extent !== "exact" || s.problem)) r.push("路段沒有確實對到地圖");
  if (d.issues.some((i) => /不同|衝突|好幾段/.test(i))) r.push("資料互相衝突");
  if (c.supersedes?.length) r.push("會取代已核准的封路，要由人決定");
  if (similarTo(d, o.approved).length) r.push("可能和已核准的封路重複");
  return r;
}
/** 依目前的草稿、已核准和已退回，更新 data/unverified/。可以重複執行 */
export function syncUnverified(root: string, now: number): { published: string[]; removed: string[] } {
  const dir = (k: string) => path.join(root, k), files = (k: string) => (fs.existsSync(dir(k)) ? fs.readdirSync(dir(k), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(dir(k), f)) : []);
  const json = (f: string): unknown => JSON.parse(fs.readFileSync(f, "utf8")), ids = (k: string) => new Set(files(k).map((f) => path.basename(f, ".json")));
  const approved = files("closures").map((f) => closureSchema.parse(json(f))), rejected = ids("rejected/closures"), published: string[] = [], removed: string[] = [], keep = new Set<string>();
  for (const f of files("drafts/closures")) {
    const p = draftSchema.safeParse(json(f)); if (!p.success || whyNot(p.data, { now, approved, rejected }).length) continue; const c = toClosure(p.data); if (!c.success) continue;
    const to = path.join(dir("unverified"), c.data.id.slice(0, 4), `${c.data.id}.json`), text = JSON.stringify(c.data, null, 1) + "\n"; keep.add(c.data.id);
    if (fs.existsSync(to) && JSON.stringify(json(to)) === JSON.stringify(c.data)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); published.push(c.data.id);
  }
  const done = new Set([...approved.map((c) => c.id), ...rejected]);
  for (const f of files("unverified")) {
    const id = path.basename(f, ".json"); if (keep.has(id)) continue;
    // 結束後仍沒審核的留下來當歷史紀錄；核准、退回，或還沒結束卻不再符合條件的就移除
    if (!done.has(id) && lastEnd(closureSchema.parse(json(f))) <= now) continue;
    fs.unlinkSync(f); removed.push(id);
  }
  return { published, removed };
}
