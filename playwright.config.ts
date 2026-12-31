import { defineConfig } from "@playwright/test";
// 需要先 npm run build。使用電腦上已安裝的 Edge，不另外下載瀏覽器。
export default defineConfig({
  testDir: "e2e", fullyParallel: true, workers: 3, timeout: 30_000, reporter: "list",
  use: { baseURL: "http://localhost:3105", channel: "msedge", serviceWorkers: "block", // 測試會攔截請求；離線功能另外在 pwa.spec.ts 測
    locale: "zh-TW", timezoneId: "America/New_York", launchOptions: { args: ["--enable-unsafe-swiftshader"] } },
  projects: [{ name: "site", testIgnore: /speed/ }, { name: "speed", testMatch: /speed/, dependencies: ["site"] }],
  webServer: { command: "npx next start -p 3105", url: "http://localhost:3105/about", reuseExistingServer: false },
});
