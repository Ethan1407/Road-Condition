import { expect, test } from "@playwright/test";
test.use({ serviceWorkers: "allow" });
test("安裝資訊：manifest、圖示和各頁的社群預覽都正確", async ({ page, request }) => {
  await page.goto("/"); const m = await (await request.get((await page.locator("link[rel=manifest]").getAttribute("href"))!)).json(); expect(m).toMatchObject({ short_name: "避封港", display: "standalone" }); expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const u of [...m.icons.map((i: { src: string }) => i.src), "/og.png", (await page.locator("link[rel=apple-touch-icon]").getAttribute("href"))!]) expect((await request.get(u)).headers()["content-type"], u).toBe("image/png");
  const seen = new Set<string>(); for (const u of ["/", "/check", "/events", "/about", "/events/2027-good-morning-taipei"]) { await page.goto(u); const t = (await page.locator('meta[property="og:title"]').getAttribute("content"))!; seen.add(t); await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://road-condition.vercel.app/og.png"); expect((await page.locator("meta[name=description]").getAttribute("content"))!.length).toBeGreaterThan(8); } expect(seen.size).toBe(5);
});
test("離線：看過的內容還在並寫明時間，即時狀況一律無法取得；快取沒有網址參數", async ({ page, context }) => {
  await page.goto("/"); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller); await page.goto("/?range=month"); await expect(page.locator(".count")).toContainText("查到"); await page.waitForTimeout(1500);
  await context.setOffline(true); await page.reload(); await expect(page.locator(".offline")).toContainText(/目前離線，顯示的是 20\d\d\/.+ 的資料/); await expect(page.locator(".count")).toContainText("查到"); await expect(page.locator(".live-box")).toContainText("目前無法取得"); await expect(page.locator(".live-box")).not.toContainText("沒有發布中的封閉"); await page.screenshot({ path: "test-results/shots/offline.png" });
  const keys = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat()); expect(keys.filter((u) => /\/api\/|\?/.test(u))).toEqual([]);
  await context.setOffline(false); await expect(page.locator(".offline")).toHaveCount(0);
});
test("有新版時馬上換新，不會卡在舊的外殼；清掉不用的舊快取", async ({ page, context }) => {
  await page.goto("/robots.txt"); await page.evaluate(() => caches.open("shell-v0")); await page.goto("/"); await page.waitForFunction(() => !!navigator.serviceWorker.controller); await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain("shell-v0");
  await page.goto("/about"); await context.route("**/about", async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace("<title>關於", "<title>新版關於") }); }); expect(await (await page.goto("/about"))!.text()).toContain("<title>新版關於");
});
