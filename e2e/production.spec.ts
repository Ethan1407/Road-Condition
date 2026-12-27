import { expect, test } from "@playwright/test";
test("正式建置沒有審核頁和寫檔 API", async ({ page, request }) => {
  for (const u of ["/review", "/api/review", "/api/review/path", "/api/review/public/index.json"]) expect((await request.get(u)).status(), u).toBe(404);
  for (const u of ["/api/review", "/api/review/path"]) expect((await request.post(u, { data: { action: "create" }, headers: { origin: "http://localhost:3105" } })).status(), u).toBe(404);
  await page.goto("/"); await expect(page.getByRole("link", { name: "審核" })).toHaveCount(0);
});
