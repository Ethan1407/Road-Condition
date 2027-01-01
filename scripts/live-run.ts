// 工作排程器每天晚上 10 點執行這一支：先送警廣（每週一，沒成功就隔天再試），再送地方公告（每天）。一個失敗不影響另一個。
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const a of [["scripts/publish-radio.ts", "--weekly"], ["scripts/publish-notices.ts"]]) { const r = spawnSync(process.execPath, a, { cwd: root, stdio: "inherit", windowsHide: true, timeout: 12 * 60_000 }); if (r.status !== 0) process.exitCode = 1; }
