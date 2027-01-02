// 省道即時封閉、底圖壞掉、資料停擺：畫面不能讓人以為沒有封路
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { kmLine, type KmFile } from "../src/lib/road-km.ts";

const KM = JSON.parse(fs.readFileSync("src/lib/road-km.json", "utf8")) as KmFile, line = (a: number, b: number) => kmLine(KM, "14甲", { from: a * 1000, to: b * 1000 })!;
const ITEM = { id: "live-24231", title: "台14甲線 18K+0~32K+781 道路封閉", area: "南投縣 仁愛鄉", reason: "為防範合歡山夜間低溫道路結冰。", kind: "預警性封閉", start: "2027-01-01T17:00:00+08:00", end: "2027-01-02T10:00:00+08:00", updatedAt: "2027-01-01T17:00:00+08:00", point: [121.1987, 24.1064], county: "nantou", counties: ["nantou"], lines: [line(18, 32.781)] };
const OK = { state: "ok", dataAt: "2027-01-01T19:50:00+08:00", fetchedAt: "2027-01-01T19:58:00+08:00", items: [ITEM] as object[] }, GONE = { state: "unavailable" };
const live = (page: Page, roads: object, radio: object = GONE) => page.route("**/api/live", (r) => r.fulfill({ json: { roads, radio } })), checked = (page: Page, at: string | null) => page.route("**/api/status", (r) => r.fulfill({ json: { at } }));
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2027-01-01T12:00:00Z")); await live(page, OK); await checked(page, "2027-01-01T05:20:00+08:00"); });
const ready = (page: Page) => expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 }), count = (page: Page) => page.locator(".count").first(), num = async (page: Page) => Number(/查到 (\d+) 項/.exec((await count(page).textContent())!)![1]);
type M = { jumpTo: (o: object) => void; queryRenderedFeatures: (o: object) => { properties: { ids?: string } }[]; getStyle: () => { sources: object } };
/** 地圖上真的畫出來的封路 */
const drawn = (page: Page, layers: string[]) => page.evaluate((l) => { const m = (document.querySelector(".map-box") as unknown as { map: M }).map; return [...new Set(m.queryRenderedFeatures({ layers: l }).flatMap((f) => String(f.properties.ids).split(",")))]; }, layers);
const jump = (page: Page, zoom: number) => page.evaluate((z) => (document.querySelector(".map-box") as unknown as { map: M }).map.jumpTo({ center: [121.25, 24.13], zoom: z }), zoom);
const gpx = (l: number[][]) => `<gpx><trk><trkseg>${l.map(([x, y]) => `<trkpt lat="${y}" lon="${x}"/>`).join("")}</trkseg></trk></gpx>`;
const ride = async (page: Page, l: number[][], date: string, time: string) => { await page.goto("/check"); await page.getByLabel("日期", { exact: true }).fill(date); await page.getByLabel("出發", { exact: true }).fill(time); await page.locator("input[type=file]").setInputFiles({ name: "a.gpx", mimeType: "", buffer: Buffer.from(gpx(l)) }); await expect(page.locator(".summary")).toBeVisible(); };

test("即時封閉在數字、清單、縣市標籤和地圖都一致", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const url of ["/", "/?date=today", "/?city=nantou"]) {
    await live(page, { ...OK, items: [] }); await page.goto(url); await expect(page.locator(".live-box")).toContainText("沒有封閉通報"); await expect(count(page)).toContainText(/查到 \d+ 項|沒有查到/); const before = await num(page).catch(() => 0);
    await live(page, OK); await page.reload(); await expect(page.locator(".items > #c-live-24231")).toBeVisible(); expect(await num(page), url).toBe(before + 1);
  }
  await page.goto("/?date=today&city=nantou"); await expect(page.locator(".items > #c-live-24231")).toBeVisible(); expect((await page.locator(".items > .item").evaluateAll((l) => l.map((e) => e.id))).slice(0, 2)).toContain("c-live-24231"); /* 和不能騎的同一級 */ await ready(page); await jump(page, 11); await expect.poll(() => drawn(page, ["line", "signs"])).toContain("live-24231"); await page.waitForTimeout(1200); await page.screenshot({ path: "test-results/shots/wuling-1440.png" });
  await page.goto("/?date=today"); await ready(page); await expect(page.locator(".county-tag", { hasText: "南投" })).toBeVisible();
  await page.goto("/?date=2027-01-02"); await expect(count(page)).toContainText("查到"); await expect(page.locator("#c-live-24231")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/?date=today&city=nantou&id=live-24231"); await ready(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/wuling-390.png" });
});
test("看路況才開放的，不寫成到時一定開放", async ({ page }) => { await live(page, { ...OK, items: [{ ...ITEM, reopen: true }] }); await page.goto("/?date=today&city=nantou&id=live-24231"); const row = page.locator("#c-live-24231"); await expect(row.locator(".when")).toContainText("之後看路況決定是否開放"); await expect(row).toContainText("預定時間到了也不一定開放"); });
test("路線檢查：沒有經過翠峰也會遇到；隔天早上也算", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await ride(page, [...line(24, 40)].reverse(), "2027-01-01", "21:00"); const c = page.locator(".conflict.hit"); await expect(c).toHaveCount(1); await expect(c).toContainText("台14甲線 18K+0~32K+781"); await expect(c).toContainText("道路全線封閉，請勿前往"); await expect(c).toContainText("即時資料，未經人工確認"); await expect(c).toContainText("自行車規定：公告沒寫"); await ready(page); await page.waitForTimeout(1200); await page.screenshot({ path: "test-results/shots/check-live-1440.png" });
  await expect(page.locator(".outcome")).toContainText("坍方通報沒有即時接入"); await expect(page.locator(".outcome")).not.toContainText("無法取得");
  await ride(page, line(24, 28), "2027-01-02", "07:00"); await expect(c).toHaveCount(1); await ride(page, line(24, 28), "2027-01-02", "13:00"); await expect(c).toHaveCount(0);
});
test("路線檢查：有即時封閉時只比對一次，不會一直重算", async ({ page }) => { await page.addInitScript(() => { const post = Worker.prototype.postMessage; Object.assign(window, { asked: 0 }); Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) { if ((a[0] as { type?: string })?.type === "check") (window as unknown as { asked: number }).asked++; return (post as (...x: unknown[]) => void).apply(this, a); } as never; }); await ride(page, line(24, 28), "2027-01-01", "21:00"); await page.waitForTimeout(1500); expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBeLessThanOrEqual(3); });
test("路線檢查：換算不出路段時一定提醒；省道讀不到時也提醒", async ({ page }) => {
  await live(page, { ...OK, items: [{ ...ITEM, lines: undefined, road: [line(0, 41)] }] }); await ride(page, line(34, 40), "2027-01-01", "21:00"); await expect(page.locator(".outcome .warn")).toContainText("這條路有即時封閉，無法確認是否在你的路段"); await expect(page.locator(".none", { hasText: "目前沒有查到已公告的封路" })).toHaveCount(0);
  await live(page, GONE); await ride(page, line(34, 40), "2027-01-01", "21:00"); await expect(page.locator(".outcome .warn")).toContainText("省道即時封閉目前無法取得"); await expect(page.locator(".outcome .warn a")).toHaveAttribute("href", /168\.thb\.gov\.tw/);
});
test("省道即時資料讀不到：清單最上面提醒", async ({ page }) => { await live(page, GONE); await page.goto("/"); const w = page.locator(".panel-scroll > .warn").first(); await expect(w).toContainText("省道即時封閉目前無法取得"); await expect(w.getByRole("link")).toHaveAttribute("href", /168\.thb\.gov\.tw/); expect(await w.evaluate((e) => !!(e.compareDocumentPosition(document.querySelector(".count")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true); });
test("公告很久沒檢查：48 小時提醒、7 天警告", async ({ page }) => {
  await checked(page, "2026-12-30T12:00:00+08:00"); await page.goto("/"); await expect(page.locator(".panel-scroll > .notice-line")).toContainText("超過 48 小時"); await checked(page, "2026-12-20T12:00:00+08:00"); await page.reload(); await expect(page.locator(".panel-scroll > .warn").first()).toContainText("資料可能不是最新"); await page.screenshot({ path: "test-results/shots/stale.png" });
  await checked(page, "2027-01-01T05:20:00+08:00"); await page.reload(); await expect(count(page)).toContainText("查到"); await expect(page.locator(".panel-scroll > .warn")).toHaveCount(0);
});
test("資料檔 404 或部分月份失敗：寫無法判斷，不寫沒有封路；即時封閉仍然列出", async ({ page }) => {
  for (const bad of ["**/data/index.json", /\/data\/closures\/(soon|north\/2027-02)\.json$/]) { await page.route(bad, (r) => r.fulfill({ status: 404, body: "" })); await page.goto("/"); await expect(page.getByRole("alert").filter({ hasText: "無法判斷有沒有封路" })).toBeVisible(); await expect(page.locator(".panel")).not.toContainText("沒有查到已公告的封路"); await expect(page.locator("#c-live-24231")).toBeVisible(); await page.unroute(bad); }
});

const TILES = "https://tiles.openfreemap.org/**";
for (const theme of ["light", "dark"] as const) {
  test(`底圖完全連不到（${theme}）：簡易底圖、封路線、路牌、縣市標籤都在，恢復後切得回去`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme); await page.emulateMedia({ colorScheme: theme }); await page.setViewportSize({ width: 1440, height: 900 }); await page.route(TILES, (r) => r.abort());
    await page.goto("/?date=today"); await ready(page); const note = page.locator(".base-note"); await expect(note).toContainText("底圖暫時無法載入，封路位置仍可查看"); await expect(page.locator(".county-tag", { hasText: "南投" })).toBeVisible(); await page.waitForTimeout(800); await page.screenshot({ path: `test-results/shots/plain-${theme}.png` });
    await jump(page, 11); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231"); await expect.poll(() => drawn(page, ["signs"])).toContain("live-24231"); await jump(page, 14); await page.waitForTimeout(800); await page.screenshot({ path: `test-results/shots/plain-${theme}-near.png` });
    await page.unroute(TILES); await note.getByRole("button", { name: "重試" }).click(); await expect(note).toHaveCount(0, { timeout: 15_000 }); await expect.poll(() => page.evaluate(() => Object.keys((document.querySelector(".map-box") as unknown as { map: M }).map.getStyle().sources))).toContain("openmaptiles"); await jump(page, 11); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231");
  });
  test(`只有圖磚失敗（${theme}）：封路線還在，並提醒`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme }); await page.route(/openfreemap\.org\/(planet|natural_earth|fonts)/, (r) => r.abort()); await page.goto("/?date=today"); await ready(page); await expect(page.locator(".base-note")).toBeVisible({ timeout: 15_000 }); await jump(page, 11); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231");
  });
}
test("底圖樣式一直沒有回應：6 秒後改用簡易底圖", async ({ page }) => { test.slow(); await page.route(/openfreemap\.org\/styles/, () => { /* 不回應 */ }); await page.goto("/?date=today"); await expect(page.locator(".items > .item").first()).toBeVisible(); await ready(page); await expect(page.locator(".base-note")).toBeVisible(); await jump(page, 11); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231"); });
test("看到一半底圖斷線：已經顯示的封路不消失", async ({ page }) => { await page.goto("/?date=today"); await ready(page); await jump(page, 11); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231"); await page.waitForTimeout(1000); await page.route(TILES, (r) => r.abort()); await jump(page, 13); await expect.poll(() => drawn(page, ["line"])).toContain("live-24231"); await expect(page.locator(".base-note")).toBeVisible(); });
test("路線檢查在底圖壞掉時照樣畫出路線和封路", async ({ page }) => { await page.route(TILES, (r) => r.abort()); await ride(page, line(24, 30), "2027-01-01", "21:00"); await ready(page); await expect(page.locator(".marker").first()).toBeVisible(); await expect(page.locator(".base-note")).toBeVisible(); });
test("全部同時失敗：不會寫成沒有封路", async ({ page }) => { for (const u of [TILES, "**/api/**", "**/data/**", "https://my-analytics-azure.vercel.app/**"]) await page.route(u, (r) => r.abort()); await page.goto("/"); await expect(page.getByRole("alert").filter({ hasText: "無法判斷" })).toBeVisible(); await expect(page.locator(".panel")).toContainText("省道即時封閉目前無法取得"); await expect(page.locator(".panel")).not.toContainText("沒有查到已公告的封路"); await page.screenshot({ path: "test-results/shots/all-failed.png" }); });
