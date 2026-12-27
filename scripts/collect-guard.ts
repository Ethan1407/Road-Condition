// 自動提交前檢查變動的檔案，有問題就中止。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { guard } from "./collect/guard.ts";
const changes = execFileSync("git", ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"], { encoding: "utf8", maxBuffer: 50_000_000 }), bad = guard(changes, (f) => fs.readFileSync(f, "utf8"));
if (bad.length) { console.error(`不提交：\n${bad.join("\n")}`); process.exit(1); }
console.log(`檢查通過，變動 ${changes.split("\0").filter(Boolean).length} 個檔案`);
