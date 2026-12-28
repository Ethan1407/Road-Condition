import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [{ id: "pbs-9", title: "台9甲線 坍方", area: "新店分局", reason: "坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] };
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "unavailable" }, radio: quiet } })); });
/** 底圖畫面本身是圖片，不檢查；其他都要符合 WCAG 2.2 AA */
const audit = async (page: Page, name: string) => { const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).exclude(".maplibregl-canvas").analyze(); return r.violations.map((v) => `${name}：${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")}（${(n.any[0]?.message ?? n.failureSummary ?? "").slice(0, 120)}）`).join("；")}`); };
for (const width of [390, 1440]) test(`無障礙 寬度 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 }); const bad: string[] = [];
  for (const u of ["/", "/?date=2026-12-31&id=2026-12-31-taipei-new-year", "/?range=week", "/events?tab=past", "/events?tab=past&view=month&month=2026-11", "/events/2027-good-morning-taipei", "/about", "/not-exist"]) { await page.goto(u); await page.waitForLoadState("load"); await page.waitForTimeout(600); bad.push(...await audit(page, u)); }
  await page.goto("/check"); bad.push(...await audit(page, "/check"));
  await page.getByLabel("日期", { exact: true }).fill("2027-01-23"); await page.getByLabel("出發", { exact: true }).fill("06:00"); await page.locator("input[type=file]").setInputFiles("tests/fixtures/test-riverside.gpx"); await page.locator(".conflict summary").first().click(); bad.push(...await audit(page, "/check 結果"));
  expect(bad).toEqual([]);
});
test("安全標頭：GPX 就算程式出錯也送不到其他網站", async ({ page }) => {
  const h = (await page.goto("/check"))!.headers(); expect(h["content-security-policy"]).toContain("connect-src 'self' https://tiles.openfreemap.org;"); expect(h["x-content-type-options"]).toBe("nosniff"); expect(h["x-powered-by"]).toBeUndefined();
  expect(await page.evaluate(() => fetch("https://example.com/", { method: "POST", body: "x", mode: "no-cors" }).then(() => "送出", () => "擋下"))).toBe("擋下");
  await page.goto("/"); await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 });
});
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
