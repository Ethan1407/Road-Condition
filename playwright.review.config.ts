import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";
// 審核工具只在開發模式存在，所以另外開一個開發伺服器，用測試專用的練習資料
export default defineConfig({
  ...base, testDir: "e2e-review", projects: undefined, outputDir: "test-results-review", workers: 2, timeout: 45_000, expect: { timeout: 15_000 },
  use: { ...base.use, baseURL: "http://localhost:3107", viewport: { width: 1440, height: 900 } },
  webServer: { command: "node scripts/practice.ts 3107 test", url: "http://localhost:3107/review", reuseExistingServer: false, timeout: 60_000 },
});
