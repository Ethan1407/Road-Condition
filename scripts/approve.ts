// 不開 /review 也能核准：npm run approve -- <id> [<id> ...]。規則和 /review 相同。
import { ReviewStore } from "../src/lib/review-store.ts";

const ids = process.argv.slice(2), store = new ReviewStore("data"), list = store.list(), drafts = new Map(list.drafts.map((d) => [d.file.closure.id, d])), events = new Map(list.eventDrafts.map((d) => [d.file.event.id, d]));
if (!ids.length) { console.error("用法：npm run approve -- <id>"); process.exit(1); }
for (const id of ids) try {
  const d = drafts.get(id), e = events.get(id);
  if (d) store.approve(d.file, d.rev);
  else if (e) store.approveEvents([{ id, rev: e.rev }]);
  else throw new Error("找不到草稿");
  console.log(`已核准 ${id}`);
} catch (e) { console.error(`${id}：${(e as Error).message}`); process.exitCode = 1; }
