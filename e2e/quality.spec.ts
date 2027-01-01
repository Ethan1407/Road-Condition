import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SITE_HOST, UMAMI_ORIGIN, UMAMI_WEBSITE_ID } from "../src/lib/config.ts";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [{ id: "pbs-9", title: "台9甲線 坍方", area: "新店分局", reason: "坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] };
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "unavailable" }, radio: quiet } })); });
/** 底圖畫面本身是圖片，不檢查；其他都要符合 WCAG 2.2 AA */
const audit = async (page: Page, name: string) => { /* 地圖移動中的標籤會經過圖例下面，等停下來再量 */ await page.waitForFunction(() => { const b = document.querySelector<HTMLElement & { map?: { isMoving(): boolean } }>(".map-box"); return !b || (!!b.map && !b.map.isMoving()); }); await page.addStyleTag({ content: "@media (max-width:767px){.top{position:static!important}}" }); /* 固定在底部的選單會蓋住剛好在那裡的連結，捲動就看得到 */ const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).exclude(".maplibregl-canvas").analyze(); return r.violations.map((v) => `${name}：${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")}（${(n.any[0]?.message ?? n.failureSummary ?? "").slice(0, 120)}）`).join("；")}`); };
for (const width of [390, 1440]) for (const scheme of ["light", "dark"] as const) test(`無障礙 寬度 ${width} ${scheme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme }); await page.setViewportSize({ width, height: 844 }); const bad: string[] = [];
  for (const u of ["/", "/?date=2026-12-31&id=2026-12-31-taipei-new-year", "/?range=week&city=nantou", "/events?tab=past", "/events?tab=past&view=month&month=2026-11", "/events/2027-good-morning-taipei", "/about", "/not-exist"]) { await page.goto(u); await page.waitForLoadState("load"); await page.waitForTimeout(600); bad.push(...await audit(page, u)); }
  await page.goto("/check"); bad.push(...await audit(page, "/check"));
  await page.getByLabel("日期", { exact: true }).fill("2027-01-23"); await page.getByLabel("出發", { exact: true }).fill("06:00"); await page.locator("input[type=file]").setInputFiles("tests/fixtures/test-riverside.gpx"); await page.locator(".conflict summary").first().click(); await page.locator(".finder > summary").click(); await expect(page.locator(".cells")).toBeVisible(); await page.locator(".share-box summary").click(); bad.push(...await audit(page, "/check 結果"));
  expect(bad).toEqual([]);
});
test("安全標頭：GPX 就算程式出錯也送不到其他網站", async ({ page }) => {
  const h = (await page.goto("/check"))!.headers(); expect(h["content-security-policy"]).toContain("connect-src 'self' https://tiles.openfreemap.org;"); expect(h["x-content-type-options"]).toBe("nosniff"); expect(h["x-powered-by"]).toBeUndefined();
  expect(await page.evaluate(() => fetch("https://example.com/", { method: "POST", body: "x", mode: "no-cors" }).then(() => "送出", () => "擋下"))).toBe("擋下");
  await page.goto("/"); await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 });
});
test("瀏覽統計：路線檢查頁不載入，本機不載入", async ({ page }) => {
  const hits: string[] = []; page.on("request", (r) => { if (r.url().startsWith(UMAMI_ORIGIN)) hits.push(r.url()); });
  await page.route(`${UMAMI_ORIGIN}/**`, (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/about"); await page.waitForTimeout(500); expect(hits).toEqual([]);
  // 用正式網址開本機的網頁
  await page.route(`https://${SITE_HOST}/**`, async (r) => { const u = new URL(r.request().url()); await r.fulfill({ response: await r.fetch({ url: `http://localhost:3105${u.pathname}${u.search}` }) }).catch(() => { /* 換頁時中斷的請求 */ }); });
  const site = `https://${SITE_HOST}`, script = page.locator("script[data-website-id]");
  await page.goto(`${site}/check`); await page.waitForTimeout(500); await expect(script).toHaveCount(0);
  await page.goto(`${site}/about`); await expect(script).toHaveCount(UMAMI_WEBSITE_ID ? 1 : 0);
  if (UMAMI_WEBSITE_ID) { await expect(script).toHaveAttribute("data-exclude-search", "true"); await expect.poll(() => hits.length).toBe(1); }
  await page.getByRole("link", { name: "路線檢查" }).click(); await page.waitForURL("**/check"); await expect(script).toHaveCount(0);
  expect(await page.evaluate((u) => fetch(u, { method: "POST", body: "x", mode: "no-cors" }).then(() => "送出", () => "擋下"), `${UMAMI_ORIGIN}/api/send`)).toBe("擋下");
});
