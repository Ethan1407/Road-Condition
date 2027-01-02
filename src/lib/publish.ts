// 把資料寫成網站讀取的檔案。建置腳本和本機審核工具共用。
import fs from "node:fs";
import path from "node:path";
import { split, type Dataset } from "./dataset.ts";
import { toIcs } from "./events.ts";
import { NO_REACH, type Reach } from "./reach.ts";

const files = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile()) : []);
export function publish(d: Dataset, out: string, reach: Reach = NO_REACH) {
  const s = split(d), wanted = new Map<string, string>(), add = (f: string, v: unknown) => wanted.set(path.join(out, f), typeof v === "string" ? v : JSON.stringify(v));
  add("index.json", { ...s.index, reach }); add("closures/soon.json", s.soon); add("event-roads.json", s.roads); add("event-sites.json", s.sites);
  for (const [r, f] of Object.entries(s.closures)) { for (const [m, v] of Object.entries(f.months)) if (v.length) add(`closures/${r}/${m}.json`, v); if (f.open.length) add(`closures/${r}/open.json`, f.open); }
  for (const [m, v] of Object.entries(s.events)) add(`events/${m}.json`, v);
  for (const e of d.events) add(`ics/${e.id}.ics`, toIcs(e, e.sources[0]!.fetchedAt));
  // 這個資料夾完全由這裡產生。Node 24 在 Windows 的中文路徑下，rmSync 會無聲失敗，留下上次預覽的草稿，
  // 所以逐檔刪除，寫完再核對一次。
  for (const f of files(out)) if (!wanted.has(f)) fs.unlinkSync(f);
  for (const [f, v] of wanted) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); }
  const stale = files(out).filter((f) => !wanted.has(f));
  if (stale.length) throw new Error(`${out} 有不屬於這次建置的檔案：${stale.join("、")}`);
}
