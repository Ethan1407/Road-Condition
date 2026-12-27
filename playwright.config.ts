import { defineConfig } from "@playwright/test";
// 需要先 npm run build:preview。使用電腦上已安裝的 Edge，不另外下載瀏覽器。
export default defineConfig({
  testDir: "e2e", fullyParallel: true, workers: 3, timeout: 30_000, reporter: "list",
  use: { baseURL: "http://localhost:3105", channel: "msedge", locale: "zh-TW", timezoneId: "America/New_York", launchOptions: { args: ["--enable-unsafe-swiftshader"] } },
  webServer: { command: "npx next start -p 3105", url: "http://localhost:3105/about", reuseExistingServer: false },
});
