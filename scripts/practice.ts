// npm run review:practice：用階段 0 的公告練習審核。資料放在 .review-practice/，每次啟動都重來，不會動到 data/。
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// 第二個參數只給自動測試用，讓測試和你的練習資料分開
const port = process.argv[2] ?? "3001", name = process.argv[3] === "test" ? "review-test" : "review-practice", base = `.${name}`;
const wipe = (d: string) => { if (fs.existsSync(d)) for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { wipe(p); fs.rmdirSync(p); } else fs.unlinkSync(p); } };
const copy = (from: string, to: string) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
wipe(base);
for (const f of fs.readdirSync("tests/fixtures/review-drafts")) copy(`tests/fixtures/review-drafts/${f}`, `${base}/data/drafts/closures/${f.slice(0, 4)}/${f}`);
for (const f of fs.readdirSync("tests/fixtures/event-drafts")) copy(`tests/fixtures/event-drafts/${f}`, `${base}/data/drafts/events/${f.slice(0, 4)}/${f}`);
for (const f of fs.readdirSync("data/events", { recursive: true, encoding: "utf8" })) if (f.endsWith(".json")) copy(path.join("data/events", f), path.join(base, "data/events", f));
if (name === "review-test") copy("tests/fixtures/review-status/closures.json", `${base}/data/status/closures.json`);
const env = { ...process.env, REVIEW_ROOT: `${base}/data`, DATA_OUT: `${base}/public`, NEXT_PUBLIC_DATA_BASE: "/api/review/public", NEXT_PUBLIC_PRACTICE: "1", PRACTICE_DIST: `.next-${name}` };
const run = (args: string[]) => new Promise<number>((r) => spawn(process.execPath, args, { env, stdio: "inherit" }).on("exit", (c) => r(c ?? 1)));
if ((await run(["scripts/build-data.ts", "--drafts"])) === 0) {
  console.log(`\n練習模式：打開 http://localhost:${port}/review\n`);
  process.exitCode = await run(["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", port]);
}
