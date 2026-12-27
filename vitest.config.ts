import { defineConfig } from "vitest/config";
// 故意用別的時區跑，確保日期判斷不受執行環境影響
export default defineConfig({ test: { include: ["tests/*.test.ts"], env: { TZ: "America/New_York" } } });
