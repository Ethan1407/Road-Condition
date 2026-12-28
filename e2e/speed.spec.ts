// 其他測試跑完後單獨執行，才不會互搶 CPU。
import { expect, test } from "@playwright/test";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [{ id: "pbs-9", title: "台9甲線 坍方", area: "新店分局", reason: "坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] };
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "unavailable" }, radio: quiet } })); });
test.describe("速度", () => {
  test.describe.configure({ mode: "serial" });
  for (const url of ["/", "/check", "/events", "/about"]) test(`一般手機網路 ${url}：主要內容 2.5 秒內`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 }); const c = await context.newCDPSession(page); await c.send("Network.enable");
    // 9 Mbps、延遲 165 毫秒，CPU 降速 4 倍
    await c.send("Network.emulateNetworkConditions", { offline: false, latency: 165, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 }); await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    let own = 0, map = 0, n = 0; const from = new Map<string, boolean>(); c.on("Network.responseReceived", (e) => from.set(e.requestId, e.response.url.startsWith("http://localhost"))); c.on("Network.loadingFinished", (e) => { if (from.get(e.requestId)) { own += e.encodedDataLength; n++; } else map += e.encodedDataLength; });
    await page.addInitScript(() => { const w = window as unknown as { lcp: number; cls: number }; w.lcp = 0; w.cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) w.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.goto(url); await page.waitForTimeout(6000); const r = await page.evaluate(() => { const w = window as unknown as { lcp: number; cls: number }; return { lcp: Math.round(w.lcp), cls: +w.cls.toFixed(3) }; });
    console.log(url, r, `網站 ${Math.round(own / 1024)} KB（${n} 次請求）、底圖 ${Math.round(map / 1024)} KB`); expect(r.lcp).toBeGreaterThan(0); expect(r.lcp).toBeLessThan(2500); expect(r.cls).toBeLessThan(0.1);
  });
});
