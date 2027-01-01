import http from "node:http";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DraftFile } from "../src/lib/draft.ts";
import type { ReviewList } from "../src/lib/review-store.ts";

const API = "/api/review", ORIGIN = { origin: "http://localhost:3107" }, DAY = "2027-01-10";
const list = async (r: APIRequestContext) => (await (await r.get(API)).json()) as ReviewList;
const post = async (r: APIRequestContext, data: unknown) => { const x = await r.post(API, { data, headers: ORIGIN }); expect(x.ok(), await x.text()).toBe(true); return (await x.json()) as { id?: string }; };
const line = { type: "LineString" as const, coordinates: [[121.52, 25.04], [121.53, 25.041]] as [number, number][] };
/** 每個測試用自己的草稿，互不影響 */
async function seed(r: APIRequestContext, title: string, patch: Partial<DraftFile["closure"]> = {}) {
  const id = (await post(r, { action: "create" })).id!, { file, rev } = (await list(r)).drafts.find((d) => d.file.closure.id === id)!;
  await post(r, { action: "save", rev, draft: { ...file, closure: { ...file.closure, title, windows: [{ start: `${DAY}T06:00:00+08:00`, end: `${DAY}T09:00:00+08:00` }], city: ["taipei"], sources: [{ name: "測試來源", url: `https://example.com/${id}`, fetchedAt: "2026-12-27T10:00:00+08:00" }], segments: [{ name: "測試路", geometry: line, extent: "exact", level: "ground", direction: "both" }], ...patch } } });
  return id;
}
const approve = async (r: APIRequestContext, id: string) => { const d = (await list(r)).drafts.find((x) => x.file.closure.id === id)!; await post(r, { action: "approve", draft: d.file, rev: d.rev }); };
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const open = async (page: Page, id: string) => { await page.goto(`/review?id=${id}`); await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 25_000 }); };
/** 位置是地圖寬高的比例 */
const tap = async (page: Page, x: number, y: number) => { const b = (await page.locator(".ed-map .map-box").boundingBox())!; await page.mouse.click(b.x + b.width * x, b.y + b.height * y); };
const saved = async (r: APIRequestContext, id: string) => (await list(r)).drafts.find((d) => d.file.closure.id === id)!.file.closure;

test("手動描線：退一步、分成兩段、核准後出現在地圖上", async ({ page, request }) => {
  const title = "描線測試", id = await seed(request, title, { segments: [{ name: "已有的路", geometry: line, extent: "exact", level: "ground", direction: "both" }, { name: "要畫的路", geometry: null, extent: "approximate", level: "ground", direction: "both" }] });
  await open(page, id);
  await expect(button(page, "核准")).toBeDisabled();
  await button(page, "手動描線").click();
  await button(page, "完成").click(); await expect(page.locator(".drawbar")).toContainText("至少要點兩個點");
  await tap(page, 0.3, 0.7); await tap(page, 0.45, 0.6); await tap(page, 0.6, 0.8);
  await button(page, "退一步").click(); await button(page, "再畫不相連的一段").click();
  await tap(page, 0.6, 0.7); await tap(page, 0.75, 0.6); await tap(page, 0.8, 0.8);
  await page.screenshot({ path: "test-results-review/draw.png" });
  await button(page, "完成").click(); await expect(page.locator(".drawbar")).toHaveCount(0);
  await button(page, "儲存草稿").click(); await expect(page.locator(".okay").first()).toContainText("已儲存草稿");
  const g = (await saved(request, id)).segments[1]!.geometry!;
  expect(g.type).toBe("MultiLineString"); expect((g.coordinates as unknown[][]).map((l) => l.length)).toEqual([2, 3]);
  await button(page, "核准").click(); await expect(page.getByRole("link", { name: "在地圖上看" })).toBeVisible();
  await page.goto(`/?date=${DAY}&id=${id}`);
  await expect(page.locator(".item[data-open] .segments li")).toHaveCount(2); await expect(page.locator(".item[data-open]")).toContainText(title);
});
test("沿道路貼合：線會跟著路彎，Esc 取消不改資料", async ({ page, request }) => {
  const id = await seed(request, "貼合測試", { segments: [{ name: "忠孝東路", geometry: line, extent: "exact", level: "ground", direction: "both" }] });
  await open(page, id); await page.waitForTimeout(1200); // 等地圖移到路段
  await button(page, "沿道路").click(); await tap(page, 0.35, 0.6); await expect(page.locator(".drawbar")).toContainText("繼續點下一個點");
  await page.keyboard.press("Escape"); await expect(page.locator(".drawbar")).toHaveCount(0); await expect(button(page, "儲存草稿")).toBeDisabled();
  await button(page, "沿道路").click(); await tap(page, 0.35, 0.6); await tap(page, 0.65, 0.7); await expect(page.locator(".drawbar")).toContainText("經過");
  await button(page, "完成").click(); await button(page, "儲存草稿").click(); await expect(page.locator(".okay").first()).toContainText("已儲存草稿");
  const g = (await saved(request, id)).segments[0]!.geometry!; expect(g.type).toBe("LineString"); expect(g.coordinates.length).toBeGreaterThan(2);
});
test("從零新增：填欄位、畫範圍、核准", async ({ page, request }) => {
  await page.goto("/review"); await button(page, "從零新增").click();
  await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 25_000 }); const id = new URL(page.url()).searchParams.get("id")!;
  await expect(button(page, "核准")).toBeDisabled(); await expect(page.locator(".editor .warn")).toContainText("沒有名稱");
  await page.getByLabel("名稱", { exact: true }).last().fill("從零新增測試");
  await page.getByLabel("封閉時段 1 開始").fill(`${DAY}T22:00`); await page.getByLabel("封閉時段 1 結束").fill(`${DAY}T20:00`);
  await expect(page.locator(".editor .warn")).toContainText("結束時間必須晚於開始時間");
  await page.getByLabel("封閉時段 1 結束").fill("2027-01-11T05:00");
  await page.getByRole("checkbox", { name: "臺北市" }).check();
  await button(page, "加一個來源").click(); await page.locator(".source").getByLabel("名稱").fill("測試公告"); await page.locator(".source").getByLabel("網址").fill("https://example.com/new");
  await button(page, "加一個路段").click(); await page.getByLabel("路段名稱").fill("測試範圍");
  await button(page, "畫範圍").click(); await tap(page, 0.45, 0.4); await tap(page, 0.6, 0.45);
  await button(page, "完成").click(); await expect(page.locator(".drawbar")).toContainText("至少要 3 個點");
  await tap(page, 0.55, 0.7); await button(page, "完成").click();
  await page.screenshot({ path: "test-results-review/new.png" });
  await button(page, "核准").click(); await expect(page.locator(".okay").first()).toContainText("已核准");
  const c = (await list(request)).approved.find((x) => x.id === id)!;
  expect(c.windows).toEqual([{ start: `${DAY}T22:00:00+08:00`, end: "2027-01-11T05:00:00+08:00" }]); expect(c.segments[0]!.geometry.type).toBe("Polygon");
});
test("退回附原因，再復原", async ({ page, request }) => {
  const title = "退回測試", id = await seed(request, title); await open(page, id);
  await button(page, "退回").click(); await page.getByLabel(/退回原因/).fill("不影響自行車"); await button(page, "確定退回").click();
  await expect(page.locator(".okay")).toContainText("已退回"); await expect(page.locator(".rows")).not.toContainText([title]);
  await page.getByText(/^已退回 \d+ 筆/).click(); const row = page.locator(".done li", { hasText: title }); await expect(row).toContainText("不影響自行車");
  await row.getByRole("button", { name: "復原" }).click(); await expect(page).toHaveURL(new RegExp(id)); await expect(page.locator(".editor h1")).toHaveText(title);
});
test("可能重複會提示，標為重複後記下是哪一筆", async ({ page, request }) => {
  const a = await seed(request, "士林夜跑交通管制"); await approve(request, a);
  const b = await seed(request, "士林夜跑交通管制公告"); await open(page, b);
  await expect(page.locator(".origin")).toContainText("可能是同一件事");
  await button(page, "標為重複").click(); await expect(page.getByLabel("已核准的封路")).toHaveValue(a); await button(page, "確定是重複").click();
  await expect(page.locator(".okay")).toContainText("已標為重複");
  expect((await list(request)).rejected.find((x) => x.closure.id === b)!.rejected.duplicateOf).toBe(a);
});
test("取代舊資料後，地圖只剩新的；舊的不能再改", async ({ page, request }) => {
  const a = await seed(request, "內湖施工舊公告"); await approve(request, a);
  const b = await seed(request, "內湖施工新公告"); await open(page, b);
  await button(page, "取代舊資料").click(); await page.getByLabel("已核准的封路").selectOption(a); await button(page, "核准後取代這筆").click();
  await expect(page.getByText("核准後取代", { exact: true })).toBeVisible(); await button(page, "核准").click(); await expect(page.getByRole("link", { name: "在地圖上看" })).toBeVisible();
  page.on("dialog", (d) => void d.accept());
  await page.getByText(/^已核准 \d+ 筆/).click(); await page.locator(".done li", { hasText: "內湖施工舊公告" }).getByRole("button", { name: "修改" }).click();
  await expect(page.locator(".stage .warn")).toContainText("已經被「內湖施工新公告」取代");
  await page.goto(`/?date=${DAY}`); await expect(page.locator(".item", { hasText: "內湖施工新公告" })).toBeVisible(); await expect(page.locator(".item", { hasText: "內湖施工舊公告" })).toHaveCount(0);
});
test("已核准的可以移回草稿修改", async ({ page, request }) => {
  const title = "改錯字測試", id = await seed(request, title); await approve(request, id); page.on("dialog", (d) => void d.accept());
  await page.goto("/review"); await page.getByText(/^已核准 \d+ 筆/).click(); await page.locator(".done li", { hasText: title }).getByRole("button", { name: "修改" }).click();
  await expect(page.locator(".editor h1")).toHaveText(title); expect((await list(request)).approved.some((c) => c.id === id)).toBe(false);
});
test("未儲存時換草稿會先問；檔案被改過時不覆蓋", async ({ page, request }) => {
  const id = await seed(request, "未儲存測試"), other = await seed(request, "另一筆草稿"); await open(page, id);
  await page.getByLabel("名稱", { exact: true }).last().fill("我改的名稱");
  let asked = 0; page.on("dialog", (d) => { asked++; void d.dismiss(); });
  await page.locator(".rows button", { hasText: "另一筆草稿" }).click(); await expect(page.locator(".editor h1")).toHaveText("我改的名稱"); expect(asked).toBe(1); expect(other).not.toBe(id);
  const d = (await list(request)).drafts.find((x) => x.file.closure.id === id)!;
  await post(request, { action: "save", rev: d.rev, draft: { ...d.file, closure: { ...d.file.closure, title: "排程更新的名稱" } } });
  await button(page, "儲存草稿").click(); await expect(page.locator(".stage .warn").first()).toContainText("已經變動");
  await expect(page.locator(".editor h1")).toHaveText("我改的名稱"); expect((await saved(request, id)).title).toBe("排程更新的名稱");
});
test("改成每天固定時段", async ({ page, request }) => {
  const id = await seed(request, "每日管制測試"); await open(page, id);
  await button(page, "改用每天固定時段").click(); await page.getByLabel("每日管制起始日").fill("2027-01-05"); await page.getByLabel(/每日管制結束日/).fill("2027-01-20");
  await page.getByLabel("刪除封閉時段 1").click(); await page.getByLabel("每日時段 1 開始").fill("21:00"); await page.getByLabel("每日時段 1 開始").blur();
  await button(page, "儲存草稿").click(); await expect(page.locator(".okay").first()).toContainText("已儲存草稿");
  expect(await saved(request, id)).toMatchObject({ windows: [], daily: { from: "2027-01-05", until: "2027-01-20", closed: [{ start: "21:00", end: "24:00" }, { start: "00:00", end: "06:00" }] } });
});
test("公告片段裡的 HTML 只當文字顯示", async ({ page, request }) => {
  const id = await seed(request, "<img src=x onerror=window.bad=1>"), d = (await list(request)).drafts.find((x) => x.file.closure.id === id)!;
  await post(request, { action: "save", rev: d.rev, draft: { ...d.file, excerpt: "<script>window.bad=1</script><img src=x onerror=window.bad=1>" } });
  await open(page, id); await expect(page.locator("blockquote")).toContainText("<script>"); expect(await page.evaluate(() => (window as unknown as { bad?: number }).bad)).toBeUndefined();
});
test("外站、假 Host、非 JSON 的寫入都被拒絕", async () => {
  const send = (headers: Record<string, string>) => new Promise<number>((ok, no) => { const r = http.request({ host: "127.0.0.1", port: 3107, path: API, method: "POST", headers }, (x) => { x.resume(); ok(x.statusCode!); }); r.on("error", no); r.end('{"action":"create"}'); });
  const json = "application/json", host = "localhost:3107";
  expect(await send({ host, origin: "http://evil.example", "content-type": json })).toBe(403);
  expect(await send({ host: "evil.example:3107", origin: "http://evil.example:3107", "content-type": json })).toBe(403);
  expect(await send({ host, "content-type": json })).toBe(403);
  expect(await send({ host, origin: "http://localhost:3107", "content-type": "text/plain" })).toBe(403);
});
test("可能重複的封路會提醒，確認不是重複後就不再出現", async ({ page, request }) => {
  const a = await seed(request, "重複檢查練習路跑"), b = await seed(request, "116年重複檢查練習路跑"); await approve(request, a); await approve(request, b);
  await page.goto("/review"); const row = page.locator(".twins li", { hasText: "重複檢查練習路跑" }); await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "已確認不是重複" }).click(); await expect(page.locator(".okay")).toContainText("已標成不是重複"); await expect(row).toHaveCount(0);
});
