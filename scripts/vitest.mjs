// Windows 上若工作目錄是小寫磁碟代號（VS Code 終端機常見），vitest 會被載入兩次而失敗。統一成大寫再執行。
import { spawnSync } from "node:child_process";
const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
process.exit(spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", ...process.argv.slice(2)], { cwd, stdio: "inherit" }).status ?? 1);
