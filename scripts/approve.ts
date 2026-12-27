// 不開 /review 也能核准：npm run approve -- <id> [<id> ...]。規則和 /review 相同。
import fs from "node:fs";
import path from "node:path";
import { ReviewStore } from "../src/lib/review-store.ts";

const ids = process.argv.slice(2), store = new ReviewStore("data"), drafts = new Map(store.list().drafts.map((d) => [d.file.closure.id, d]));
if (!ids.length) { console.error("用法：npm run approve -- <id>"); process.exit(1); }
for (const id of ids) try {
  const d = drafts.get(id), from = path.join("data/drafts/events", id.slice(0, 4), `${id}.json`), to = path.join("data/events", id.slice(0, 4), `${id}.json`);
  if (d) store.approve(d.file, d.rev);
  else if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(from)) throw new Error("找不到草稿");
  else if (fs.existsSync(to)) throw new Error("已經有相同編號的活動，沒有覆蓋");
  else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); }
  console.log(`已核准 ${id}`);
} catch (e) { console.error(`${id}：${(e as Error).message}`); process.exitCode = 1; }
