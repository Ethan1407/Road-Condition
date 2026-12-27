// 把草稿改成已審核：npm run approve -- <id> [<id> ...]。階段 3 的 /review 完成後由它取代。
import fs from "node:fs";
import path from "node:path";
import { toIso } from "../src/lib/time.ts";

const ids = process.argv.slice(2);
if (!ids.length) { console.error("用法：npm run approve -- <id>"); process.exit(1); }
for (const id of ids) for (const kind of ["closures", "events"]) {
  const root = `data/drafts/${kind}`; if (!fs.existsSync(root)) continue;
  for (const f of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((x) => path.basename(x) === `${id}.json`)) {
    const from = path.join(root, f), to = path.join(`data/${kind}`, f), v = JSON.parse(fs.readFileSync(from, "utf8"));
    if (fs.existsSync(to)) { console.error(`${to} 已存在，沒有覆蓋`); process.exitCode = 1; continue; }
    if (kind === "closures") { v.verification = "verified"; v.verifiedAt = toIso(Date.now()); }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, JSON.stringify(v, null, 1) + "\n"); fs.unlinkSync(from); console.log(`已核准 ${to}`);
  }
}
