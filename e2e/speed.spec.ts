// 其他測試跑完後單獨執行，才不會互搶 CPU。
import { expect, test } from "@playwright/test";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [{ id: "pbs-9", title: "台9甲線 坍方", area: "新店分局", reason: "坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] };
test.beforeEach(async ({ page }) => { /* 用現在的時間：合併的封路檔從建置當月開始 */ await page.clock.setFixedTime(new Date()); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "ok", dataAt: new Date().toISOString(), items: [] }, radio: quiet } })); });
// 離線用的背景程式抓檔案不受限速影響，會讓數字太好看
test.use({ serviceWorkers: "block" });
test.describe("速度", () => {
  test.describe.configure({ mode: "serial" });
  // 下載速度（Mbps）和延遲（毫秒）。CPU 都降速 4 倍
  for (const [net, mbps, latency] of [["一般手機網路", 9, 165], ["慢速 4G", 1.6, 150]] as const) for (const url of ["/", "/check", "/events", "/about"]) test(`${net} ${url}：主要內容 2.5 秒內`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 }); const c = await context.newCDPSession(page); await c.send("Network.enable");
    await c.send("Network.emulateNetworkConditions", { offline: false, latency, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: 1.5e6 / 8 }); await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    let own = 0, map = 0, n = 0; const from = new Map<string, boolean>(); c.on("Network.responseReceived", (e) => from.set(e.requestId, e.response.url.startsWith("http://localhost"))); c.on("Network.loadingFinished", (e) => { if (from.get(e.requestId)) { own += e.encodedDataLength; n++; } else map += e.encodedDataLength; });
    await page.addInitScript(() => { const w = window as unknown as { lcp: number; cls: number }; w.lcp = 0; w.cls = 0; const t = setInterval(() => { if (document.querySelector(".count")?.textContent?.includes("查到")) { (w as unknown as { full: number }).full = Math.round(performance.now()); clearInterval(t); } }, 30); new PerformanceObserver((l) => { for (const e of l.getEntries()) { w.lcp = e.startTime; (w as unknown as { el: string }).el = ((e as unknown as { element?: Element }).element?.textContent ?? "").slice(0, 24); } }).observe({ type: "largest-contentful-paint", buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.goto(url); await page.waitForTimeout(6000); const r = await page.evaluate(() => { const w = window as unknown as { lcp: number; cls: number }; return { lcp: Math.round(w.lcp), el: (w as unknown as { el: string }).el, cls: +w.cls.toFixed(3) }; });
    const full = url === "/" ? `、清單完整 ${await page.evaluate(() => (window as unknown as { full: number }).full)} 毫秒` : "";
    const shown = await page.locator(".map canvas").count().then((n) => (n ? "地圖已出現" : ""));
    console.log(net, url, r, shown + full, `網站 ${Math.round(own / 1024)} KB（${n} 次請求）、底圖 ${Math.round(map / 1024)} KB`); expect(r.lcp).toBeGreaterThan(0); expect(r.lcp).toBeLessThan(2500); expect(r.cls).toBeLessThan(0.1);
  });
});
