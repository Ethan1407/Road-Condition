import { expect, test } from "@playwright/test";
test.describe.configure({ mode: "serial" });
test("活動：篩選、全選、整批核准，核准後出現在行事曆", async ({ page }) => {
  await page.goto("/review"); await page.getByRole("button", { name: /^活動 / }).click();
  await expect(page.getByRole("heading", { name: "審核活動" })).toBeVisible();
  await page.locator(".ev-filter select").first().selectOption("臺南市"); await expect(page.locator(".ev-rows>li")).toHaveCount(2);
  await page.getByRole("button", { name: "全選這 2 場" }).click(); await expect(page.locator(".ev-bar")).toContainText("已選 2 場");
  await page.screenshot({ path: "test-results-review/events.png" });
  await page.getByRole("button", { name: "核准選取的活動" }).click(); await expect(page.locator(".okay")).toContainText("已核准 2 場活動");
  await page.goto("/events?q=練習路跑甲"); await expect(page.getByText("練習路跑甲").first()).toBeVisible();
});
test("活動：缺縣市不能核准，補上後可以", async ({ page }) => {
  await page.goto("/review?tab=events"); const row = page.locator(".ev-rows>li", { hasText: "練習繞圈賽丁" });
  await expect(row).toContainText("沒有縣市"); await row.getByRole("checkbox").check(); await expect(page.getByRole("button", { name: "核准選取的活動" })).toBeDisabled();
  await row.getByRole("button", { name: "修改" }).click(); await row.getByLabel("縣市").selectOption("桃園市"); await row.getByRole("button", { name: "儲存修改" }).click();
  await expect(page.locator(".okay")).toContainText("已儲存"); await expect(row).not.toContainText("沒有縣市");
  if (!(await row.getByRole("checkbox").isChecked())) await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: "核准選取的活動" }).click(); await expect(page.locator(".okay")).toContainText("已核准 1 場活動");
});
test("活動：有疑問的不會被全選帶到；退回後可以復原", async ({ page }) => {
  page.on("dialog", (d) => void d.accept()); await page.goto("/review?tab=events");
  await page.getByRole("button", { name: /^全選這/ }).click(); const row = page.locator(".ev-rows>li", { hasText: "練習路跑戊" }), box = row.getByRole("checkbox"); await expect(box).not.toBeChecked(); await page.getByRole("button", { name: "全部取消" }).click();
  await box.check(); await page.getByLabel("退回原因").fill("日期不對"); await page.getByRole("button", { name: "退回", exact: true }).click(); await expect(page.locator(".okay")).toContainText("已退回 1 場活動"); await expect(row).toHaveCount(0);
  await page.getByText("已退回 1 場", { exact: true }).click(); await page.getByRole("button", { name: "復原" }).click(); await expect(row).toBeVisible();
});
test("賽前比對：列出差異和還沒看到公告的活動", async ({ page }) => {
  await page.goto("/review"); const panel = page.locator("details", { hasText: "賽前比對：找到 2 則官方公告" });
  await expect(panel).toContainText("時間不同：公告是 2 月 7 日 05:00"); await expect(panel).toContainText("和已核准的資料一致");
  await page.getByText("兩週內比賽、還沒看到官方公告 1 場").click(); await expect(page.getByText("練習路跑丙")).toBeVisible();
  await page.screenshot({ path: "test-results-review/official.png" });
});
test("缺資料的活動：貼上文字找出時間，存檔時不送出原文", async ({ page }) => {
  const sent: string[] = []; page.on("request", (r) => { if (r.method() === "POST") sent.push(r.postData() ?? ""); });
  await page.goto("/review?tab=events"); const box = page.locator(".missing"); await box.locator("> summary").click(); const row = box.locator(".miss-rows>li", { hasText: "缺 起跑時間" }).first(); await expect(row).toBeVisible(); const name = await row.locator("b").first().textContent();
  await row.getByRole("button", { name: "補資料" }).click(); await row.getByLabel("貼上文字").fill("秘密暗號 2027年賽事簡章\n上午6時20分 鳴槍起跑\n距離 21K"); await row.getByRole("button", { name: "找出資料" }).click();
  await expect(row.getByLabel("貼上文字")).toHaveValue(""); await expect(row.getByLabel("起跑時間")).toHaveValue("06:20"); await expect(row.getByRole("button", { name: "核對過了，存檔" })).toBeDisabled();
  await row.getByLabel("資料來源網址（必填）").fill("https://example.com/rules"); await page.screenshot({ path: "test-results-review/missing.png" }); await row.getByRole("button", { name: "核對過了，存檔" }).click();
  await expect(page.locator(".okay")).toContainText("已補上資料"); await expect(box.locator(".miss-rows>li", { hasText: name! }).filter({ hasText: "起跑時間" })).toHaveCount(0);
  expect(sent.length).toBeGreaterThan(0); expect(sent.join()).toContain("06:20"); expect(sent.join()).not.toContain("秘密暗號");
});
