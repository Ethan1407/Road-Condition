import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [{ id: "pbs-9", title: "台9甲線 坍方", area: "新店分局", reason: "坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] };
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "unavailable" }, radio: quiet } })); });
/** 底圖畫面本身是圖片，不檢查；其他都要符合 WCAG 2.2 AA */
const audit = async (page: Page, name: string) => { await page.addStyleTag({ content: "@media (max-width:767px){.top{position:static!important}}" }); /* 固定在底部的選單會蓋住剛好在那裡的連結，捲動就看得到 */ const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).exclude(".maplibregl-canvas").analyze(); return r.violations.map((v) => `${name}：${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")}（${(n.any[0]?.message ?? n.failureSummary ?? "").slice(0, 120)}）`).join("；")}`); };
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
