import { expect, test, type Page } from "@playwright/test";

// 固定在臺北 2026-12-27（日）10:00；瀏覽器時區設成紐約，確認網站不看裝置時區
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await live(page, { state: "ok", dataAt: "2026-12-27T09:52:00+08:00", items: [] }); await checked(page, "2026-12-27T05:20:00+08:00"); });
const checked = (page: Page, at: string | null) => page.route("**/api/status", (r) => r.fulfill({ json: { at } }));
/** 測試不連到真的示警平台 */
const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [] };
const live = (page: Page, roads: unknown, radio: unknown = quiet) => page.route("**/api/live", (r) => r.fulfill({ json: { roads, radio } }));
const mapReady = async (page: Page) => {
  await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 });
  expect((await page.locator(".map-box").boundingBox())!.height).toBeGreaterThan(200); // 曾因樣式衝突變成 0，地圖全白
};
const count = (page: Page) => page.locator(".count");
/** 打開「更多日期」 */
const dates = async (page: Page) => { const b = page.getByRole("button", { name: "更多日期" }); if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); };
const kind = (page: Page) => page.getByRole("combobox", { name: "種類" });

test("首頁先看接下來半年，一下就能換今天、明天、週末和其他期間", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/"); const day = page.locator(".day-now"), on = (n: string) => page.getByRole("button", { name: n, exact: true });
  await expect(day).toHaveText("接下來半年"); await expect(count(page)).toContainText("接下來半年全台查到"); expect(new URL(page.url()).search).toBe(""); await expect(page.getByRole("button", { name: "清除篩選" })).toHaveCount(0); await expect(page.locator(".item").nth(10)).toBeAttached(); const many = await count(page).textContent(); await page.goto("/?range=half"); await expect(count(page)).toHaveText(many!); await page.goto("/");
  await on("今天").click(); await expect(day).toHaveText("今天 12/27（日）"); await expect(on("今天")).toHaveAttribute("aria-pressed", "true"); await expect(count(page)).toContainText("今天全台查到"); await expect(page).toHaveURL(/date=today/); await page.reload(); await expect(day).toHaveText("今天 12/27（日）");
  for (const v of await page.locator(".items .item:not(.live-box .item) .ride").allTextContents()) expect(v).toMatch(/不能騎|只能牽行|可以騎|公告沒寫|還沒公告/);
  await on("明天").click(); await expect(day).toHaveText("明天 12/28（一）"); await expect(page).toHaveURL(/date=2026-12-28/);
  await on("這週末").click(); await expect(day).toHaveText("今天 12/27（日）"); /* 今天是週日，這週末只剩今天 */ await dates(page); await on("下週末").click(); await expect(day).toHaveText("1/2 到 1/3"); await expect(page.locator(".time")).toHaveCount(0);
  await dates(page); await on("半年").click(); await expect(count(page)).toContainText("查到"); await expect(page.locator(".item").nth(10)).toBeAttached(); await on("今天").click(); await expect(day).toHaveText("今天 12/27（日）"); await expect(page).toHaveURL(/date=today/); await expect(page).not.toHaveURL(/range=/);
  await kind(page).selectOption("race"); await expect(day).toHaveText("今天 12/27（日）");
  await mapReady(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/home-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator(".map-brand")).toContainText("避封港"); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/shots/home-390.png" });
});
test("只寫時間的舊網址仍是今天；從半年換成單日會停在今天", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?time=12:00"); const day = page.locator(".day-now"); await expect(day).toContainText("今天"); await page.locator(".time.on-map input").focus(); await page.keyboard.press("Home"); await expect(page).not.toHaveURL(/time=/); await expect(day).toContainText("今天");
  await page.goto("/"); await dates(page); await page.getByRole("button", { name: "單日", exact: true }).click(); await expect(day).toContainText("今天");
});
test("長期施工收成一行並寫數量，點開才列出", async ({ page }) => {
  await page.goto("/?range=half"); const g = page.locator(".group"); await expect(g.locator("summary")).toHaveText(/^長期施工和常態管制 \d+ 項，其中 \d+ 項不能騎$/); await expect(g.locator(".item").first()).toBeHidden(); await g.locator("summary").click(); await expect(g.locator(".item").first()).toBeVisible();
});
test("選縣市：清單、等級和地圖一起換，下次會記住；分享的網址優先", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?range=half"); await mapReady(page); await page.getByRole("combobox", { name: "縣市" }).selectOption("連江縣"); await expect(page).toHaveURL(/city=lienchiang/); await expect(page.locator(".level")).toContainText("基本"); await expect(count(page)).toContainText("連江縣沒有查到");
  await page.goto("/"); await expect(page.getByRole("combobox", { name: "縣市" })).toHaveValue("lienchiang"); await page.goto("/?city=taipei"); await expect(page.getByRole("combobox", { name: "縣市" })).toHaveValue("taipei"); await expect(page.locator(".level")).toContainText("每天檢查");
  await page.goto("/?date=2027-01-23&id=2027-01-23-good-morning-taipei"); await expect(page.locator(".item[data-open]")).toHaveCount(1); // 記住的縣市不能把分享的那筆篩掉
  await page.goto("/"); await page.getByRole("combobox", { name: "縣市" }).selectOption(""); await page.goto("/"); await expect(page.getByRole("combobox", { name: "縣市" })).toHaveValue("");
});
test("我的位置：同意才用，只移動地圖，不送出座標", async ({ page, context }) => {
  const sent: string[] = []; page.on("request", (x) => sent.push(x.url() + (x.postData() ?? ""))); await context.grantPermissions(["geolocation"], { origin: "http://localhost:3105" }); await context.setGeolocation({ latitude: 23.97395, longitude: 120.98215 });
  await page.goto("/"); await mapReady(page); await page.getByRole("button", { name: "我的位置" }).click(); await expect(page.locator(".place-pin")).toHaveText("我的位置"); await page.waitForTimeout(1500); expect(sent.filter((u) => /23\.97|120\.98/.test(u))).toEqual([]); expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe("{}");
});
test("同一處有好幾筆封路：點下去會列出來選", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?range=half&city=taipei"); await mapReady(page); await page.waitForTimeout(2500); const m = (await page.locator(".map").boundingBox())!, box = page.locator(".chooser");
  for (let y = 200; y < 560 && !(await box.count()); y += 14) for (let x = 260; x < 720 && !(await box.count()); x += 18) await page.mouse.click(m.x + x, m.y + y);
  await expect(box.locator("li").nth(1)).toBeVisible(); await page.screenshot({ path: "test-results/shots/chooser-1440.png" }); const name = await box.locator("li b").nth(1).textContent(); await box.locator("li button").nth(1).click(); await expect(page.locator(".item[data-open]")).toContainText(name!); await expect(box).toHaveCount(0);
});
test("深色模式：跟隨系統、可以改，重新整理會記住，地圖和封路線都會重畫", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" }); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?date=2027-01-23&id=2027-01-23-good-morning-taipei"); const html = page.locator("html"), styles: string[] = []; page.on("request", (x) => { if (/\/styles\//.test(x.url())) styles.push(x.url()); });
  await expect(html).toHaveAttribute("data-theme", "dark"); await mapReady(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/dark-1440.png" });
  await page.getByLabel("外觀").selectOption("light"); await expect(html).toHaveAttribute("data-theme", "light"); await expect.poll(() => styles.some((u) => u.endsWith("/positron"))).toBe(true); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/dark-to-light-1440.png" });
  await page.reload(); await expect(html).toHaveAttribute("data-theme", "light"); await expect(page.getByLabel("外觀")).toHaveValue("light"); await page.getByLabel("外觀").selectOption("system"); await expect(html).toHaveAttribute("data-theme", "dark");
});
test("分享封路：沒有系統分享時複製網址，打開是同一筆", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]); await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); });
  await page.goto("/?range=half"); const item = page.locator(".item", { hasText: "早安臺北" }); await item.getByRole("button").first().click(); await item.getByRole("button", { name: "分享" }).click(); await expect(item.locator(".share")).toContainText("已複製");
  const url = await page.evaluate(() => navigator.clipboard.readText()); expect(url).toContain("id=2027-01-23-good-morning-taipei"); await page.goto(url.replace(/^.*?(http)/s, "$1")); await expect(page.locator(".item[data-open]")).toContainText("早安臺北");
});
test("封路項目可以到活動介紹和活動網站", async ({ page }) => {
  await page.goto("/?date=2026-10-18"); const item = page.locator(".item", { hasText: "寶礦力路跑" }); await item.getByRole("button").first().click();
  const site = item.getByRole("link", { name: /活動網站/ }); await expect(site).toHaveAttribute("href", "https://psr2026.pocari.com.tw/"); await expect(site).toHaveAttribute("target", "_blank"); await expect(site).toHaveAttribute("rel", /noopener/); await page.screenshot({ path: "test-results/shots/event-links.png" });
  await item.getByRole("link", { name: "活動介紹" }).click(); await expect(page).toHaveURL(/\/events\/2026-10-18-/); await expect(page.locator("h1")).toContainText("寶礦力路跑");
});
test("搜尋地名：選了就移到那裡，鍵盤可操作，不送出輸入文字", async ({ page }) => {
  const sent: string[] = []; page.on("request", (r) => sent.push(decodeURIComponent(r.url())));
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/"); await mapReady(page);
  const box = page.getByRole("combobox", { name: "輸入地名" }), list = page.getByRole("listbox", { name: "搜尋結果" }); expect(sent.some((u) => u.includes("/places/"))).toBe(false);
  await box.fill("臺北101"); await expect(list.getByRole("option").first()).toContainText("臺北101"); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/shots/search-1440.png" });
  await box.press("ArrowDown"); await expect(list.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true"); await box.press("ArrowUp"); await box.press("Enter");
  await expect(list).toBeHidden(); const pin = page.locator(".place-pin"); await expect(pin).toHaveText("臺北101"); await page.waitForTimeout(2500);
  const m = (await page.locator(".map").boundingBox())!, p = (await pin.boundingBox())!; expect(Math.abs(p.x + p.width / 2 - (m.x + m.width / 2))).toBeLessThan(5); expect(Math.abs(p.y + p.height - (m.y + m.height / 2))).toBeLessThan(40); // 避開下方的時間軸，會偏上一點
  await page.screenshot({ path: "test-results/shots/search-done-1440.png" }); expect(sent.filter((u) => u.includes("臺北101"))).toEqual([]);
  await box.fill("沒有這個地方"); await expect(page.locator(".search-note")).toContainText("找不到這個地名"); await page.getByRole("button", { name: "清除搜尋" }).click(); await expect(pin).toHaveCount(0);
  await box.fill("埔里八德夜市"); await expect(list.getByRole("option").first()).toContainText("南投縣埔里鎮"); await box.fill(""); // 眼前這一區沒有的，會再找其他縣市
  await page.setViewportSize({ width: 360, height: 740 }); await box.blur(); await page.locator(".legend summary").click(); await page.getByRole("button", { name: "搜尋地名" }).click(); await box.fill("板橋"); await expect(list.getByRole("option").first()).toBeVisible(); await page.screenshot({ path: "test-results/shots/search-360.png" });
  const s = (await page.locator(".place-search").boundingBox())!, l = (await page.locator(".legend summary").boundingBox())!; expect(s.x).toBeGreaterThanOrEqual(l.x + l.width); // 結果不能被下方的清單蓋住
  const last = list.getByRole("option").last(); await last.scrollIntoViewIfNeeded(); await last.click(); await expect(pin).toHaveCount(1);
});
test("地名資料載入失敗時說明並可重試", async ({ page }) => {
  await page.route("**/places/*.json", (r) => r.abort()); await page.goto("/"); const box = page.getByRole("combobox", { name: "輸入地名" }); await box.fill("板"); await expect(page.locator(".search-note")).toContainText("載入失敗");
  await page.unroute("**/places/*.json"); await box.fill("板橋"); await expect(page.locator(".place-search").getByRole("option").first()).toBeVisible();
});
test("指定日期用臺北的今天，選日期會寫進網址", async ({ page }) => {
  await page.goto("/?date=2026-12-27");
  await expect(page.locator(".day-now")).toHaveText("今天 12/27（日）");
  await page.setViewportSize({ width: 1440, height: 900 }); await dates(page); await page.getByLabel("選擇日期").fill("2027-01-02");
  await expect(page).toHaveURL(/date=2027-01-02/);
});
test("接下來一週、一個月、半年：列出路段，選日期會離開", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?date=2026-12-27");
  const top = async (s: string) => (await page.locator(s).boundingBox())!.y;
  await dates(page); expect(await top(".day-now")).toBeLessThan(await top(".ranges")); expect(await top(".ranges")).toBeLessThan(await top(".selects"));
  const run = page.locator(".item", { hasText: "早安臺北" });
  await page.getByRole("button", { name: "一週", exact: true }).click();
  await expect(page).toHaveURL(/range=week/); await expect(page.locator(".day-now")).toHaveText("接下來一週");
  await expect(page.locator(".item", { hasText: "臺北跨年晚會" })).toContainText("路段："); await expect(run).toHaveCount(0); await expect(page.locator(".time")).toHaveCount(0);
  await page.getByRole("button", { name: "一個月", exact: true }).click(); await expect(run).toContainText(/1\/23 06:00–\d\d:\d\d，另有 3 個時段/); await expect(page.locator("#c-2026-11-09-route-7-daman")).toContainText("每天 00:00–08:00、08:30–12:00");
  await expect(page.locator(".item", { hasText: "臺北跨年晚會" })).toHaveCount(1); // 跨月的只出現一次
  await mapReady(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/range-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/shots/range-390.png" }); await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "半年", exact: true }).click(); await expect(page).toHaveURL(/range=half/); await expect(count(page)).toContainText("接下來半年全台查到");
  await dates(page); await page.getByRole("button", { name: "單日" }).click(); await page.getByLabel("選擇日期").fill("2027-01-23"); await expect(page).not.toHaveURL(/range=/); await expect(run).toHaveCount(1);
  // 快速區間從所選日期起算，換開始日跟著移動
  await page.getByRole("button", { name: "一週", exact: true }).click(); await expect(page.locator(".day-now")).toHaveText("1/23 到 1/29"); await expect(run).toHaveCount(1);
  await dates(page); await page.getByLabel("開始日期").fill("2027-01-24"); await expect(page.locator(".day-now")).toHaveText("1/24 到 1/30"); await expect(run).toHaveCount(0);
});
test("自訂區間：開始和結束都能選，之前的不列，未來的點開才顯示", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/?date=2027-01-10");
  await dates(page); await page.getByRole("button", { name: "區間", exact: true }).click(); await page.getByLabel("結束日期").fill("2027-01-20");
  await expect(page).toHaveURL(/until=2027-01-20/); await expect(page.locator(".day-now")).toHaveText("1/10 到 1/20");
  await expect(page.locator(".item", { hasText: "渣打臺北公益馬拉松" })).toHaveCount(1); await expect(page.locator(".item", { hasText: "臺北跨年晚會" })).toHaveCount(0);
  const run = page.locator(".item", { hasText: "早安臺北" }), more = page.getByRole("button", { name: "查看未來封路路段" }); await expect(run).toHaveCount(0); await more.click(); await expect(run).toHaveCount(1); await expect(page.locator(".item", { hasText: "臺北跨年晚會" })).toHaveCount(0); await expect(page.locator(".item", { hasText: "渣打臺北公益馬拉松" })).toHaveCount(1);
  await run.getByRole("button").first().click(); await expect(run.locator(".segments li").first()).toBeVisible();
  await page.getByRole("button", { name: "收起未來封路路段" }).click(); await expect(run).toHaveCount(0);
  await page.getByLabel("開始日期").fill("2027-01-25"); await expect(page.locator(".day-now")).toHaveText("2027/1/25（一）");
});
test("區間模式在各種寬度都不會超出欄位", async ({ page }) => {
  for (const [w, h] of [[1440, 900], [900, 800], [390, 844], [320, 640]] as const) {
    await page.setViewportSize({ width: w, height: h }); await page.goto("/?range=half"); await expect(page.locator(".count").first()).toBeVisible(); if (w < 900) await page.locator(".summary-toggle").click(); await dates(page);
    const out = await page.evaluate(() => { const c = document.querySelector(".controls")!.getBoundingClientRect(); return [...document.querySelectorAll(".controls *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > c.right + 1; }).map((e) => e.textContent); });
    expect(out, String(w)).toEqual([]); await page.screenshot({ path: `test-results/shots/span-${w}.png` });
  }
});
test("跨年管制跨夜：凌晨 2 點仍是第三階段，中午只剩市府路和新仁愛路", async ({ page }) => {
  await page.goto("/?date=2027-01-01&time=02:00&id=2026-12-31-taipei-new-year");
  await expect(page.locator(".segments li")).toHaveCount(3);
  for (const n of ["市府路（", "新仁愛路（", "第三階段管制區"]) await expect(page.locator(".segments li").filter({ hasText: n }).first()).toBeVisible();
  await page.goto("/?date=2027-01-01&time=12:00&id=2026-12-31-taipei-new-year");
  await expect(page.locator(".segments li")).toHaveCount(2); // 公告寫明市府路和新仁愛路封到 1/2 中午
  await expect(page.locator(".segments li").nth(0)).toContainText("市府路（"); await expect(page.locator(".segments li").nth(1)).toContainText("新仁愛路（");
});
test("時間軸用鍵盤可調整，寫進網址", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?date=2026-12-31");
  const s = page.locator(".time.on-map input");
  await expect(s).toHaveAttribute("aria-valuetext", "整天");
  await s.focus(); await page.keyboard.press("End");
  await expect(page).toHaveURL(/time=23%3A30|time=23:30/);
  await expect(s).toHaveAttribute("aria-valuetext", "23:30");
});
test("種類篩選", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?date=2026-12-06");
  await expect(count(page)).toContainText("查到");
  const all = await page.locator(".item").count();
  await expect(kind(page).locator("option")).toHaveText(["全部種類", "賽事", "大型活動", "河濱", "道路施工", "山區道路", "水門"]);
  await kind(page).selectOption("race"); await expect(page).toHaveURL(/type=race/);
  await expect(page.locator(".item")).not.toHaveCount(all); const race = await page.locator(".item").count();
  // 縣市和種類兩個選單一樣高、並排
  const [a, b] = await page.locator(".selects select").evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.height]; })); expect(a).toEqual(b);
  await kind(page).selectOption(""); await expect(page).not.toHaveURL(/type=/); await expect(page.locator(".item")).toHaveCount(all);
  // 以前分享的網址可能有好幾種，照樣有效，選單上寫得出來
  await page.goto("/?date=2026-12-06&type=race,event"); await expect(kind(page).locator("option:checked")).toHaveText("賽事、大型活動"); await expect(page.locator(".item").first()).toBeVisible(); expect(await page.locator(".item").count()).toBeGreaterThanOrEqual(race);
});
test("過去日期沒有資料時不能說沒有封路", async ({ page }) => {
  await page.goto("/?date=2026-07-01");
  await expect(count(page)).toContainText("沒有這天的紀錄");
  await expect(page.locator(".history")).toContainText("歷史資料");
  await page.goto("/?date=2026-01-01");
  await expect(page.locator(".warn").first()).toContainText("最早只能查到");
});
test("封路內容：來源、時段、自行車與審核時間", async ({ page }) => {
  await page.goto("/?date=2027-01-23&id=2027-01-23-good-morning-taipei");
  const item = page.locator(".item[data-open]");
  await expect(item).toContainText("自行車"); await expect(item).toContainText(/最後確認：20\d\d\//); await expect(item).not.toContainText("未確認");
  await expect(item.locator(".sources-of a").first()).toHaveAttribute("href", /^https?:/);
  await expect(page.locator(".preview")).toHaveCount(0); // 正式建置不含草稿
});
test("未審核的封路有「未確認」標示", async ({ page }) => {
  await page.route(/\/data\/closures\/(soon|north\/2027-01)\.json$/, async (r) => { const j = await (await r.fetch()).json(); for (const c of j) { c.verification = "unverified"; delete c.verifiedAt; } await r.fulfill({ json: j }); });
  await page.goto("/?date=2027-01-23&id=2027-01-23-good-morning-taipei");
  const item = page.locator(".item[data-open]"); await expect(item).toContainText("未確認"); await expect(item).toContainText("尚未審核");
});
test("點地圖上的線會打開那筆封路", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?date=2026-11-08&event=2026-invoice-run"); await mapReady(page);
  await page.waitForTimeout(2500); // 等縮放動畫和圖磚
  await page.locator(".item[data-open] h2 button").click();
  await expect(page.locator(".item[data-open]")).toHaveCount(0);
  const box = (await page.locator(".map").boundingBox())!;
  // 賽道繞著畫面中央，從中央往外掃，直到點到線
  for (let r = 0; r <= 300 && !(await page.locator(".item[data-open]").count()); r += 20) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { if (await page.locator(".item[data-open]").count()) break; await page.mouse.click(box.x + box.width / 2 + dx!, box.y + box.height / 2 + dy!); await page.waitForTimeout(40); }
  await expect(page.locator(".item[data-open]")).toHaveCount(1);
});
test("地圖和活動互相連結", async ({ page }) => {
  await page.goto("/events");
  await page.getByLabel("搜尋名稱").fill("早安臺北"); const row = page.locator(".event-list > li").filter({ hasText: "早安臺北" });
  await row.getByRole("link", { name: "看封路" }).click();
  await expect(page.locator(".item[data-open]")).toHaveCount(1);
  await page.locator(".item[data-open]").getByRole("link", { name: "活動介紹" }).click();
  await expect(page).toHaveURL(/\/events\/2027-good-morning-taipei/);
  await expect(page.locator(".mini-map .map[data-ready]")).toBeVisible({ timeout: 20_000 });
});
test("活動：過去沒有報名鈕，縣市會記住，月曆可點", async ({ page }) => {
  await page.goto("/events?tab=past");
  const rows = page.locator(".event-list > li"); await expect(rows.first()).toContainText("活動已結束"); await expect(page.locator(".count")).toHaveText(/^\d+ 場活動$/);
  await expect(page.locator(".event-list").locator(".button", { hasText: /報名$/ })).toHaveCount(0); await expect(page.locator(".event-list .plain-link").first()).toBeVisible();
  const more = page.locator(".filter-toggle"); if (await more.isVisible()) await more.click();
  await page.getByLabel("縣市").selectOption("桃園市");
  await expect(rows.filter({ hasText: "大溪落羽松馬拉松" })).toHaveCount(1); await expect(rows.filter({ hasNotText: "桃園市" })).toHaveCount(0);
  await page.goto("/events"); await expect(page).toHaveURL(/city=/);
  await page.goto("/events?tab=past&view=month&month=2026-11");
  await page.getByRole("button", { name: /2026\/11\/22/ }).click(); await expect(page.locator(".count")).toContainText("2026/11/22");
  await expect(rows.filter({ hasNotText: "11/22" })).toHaveCount(0); await expect(rows.filter({ hasText: "大溪落羽松馬拉松" })).toHaveCount(1);
});
test(".ics 可下載，不存在的活動回 404", async ({ request }) => {
  const r = await request.get("/data/ics/2027-good-morning-taipei.ics");
  expect(r.ok()).toBe(true); expect(await r.text()).toContain("BEGIN:VEVENT");
  expect((await request.get("/events/no-such-event")).status()).toBe(404);
});
test("最後檢查公告和最後更新資料分開寫；讀不到就不寫，太久會提醒", async ({ page }) => {
  const foot = page.locator(".foot"); await page.goto("/"); await expect(foot).toContainText("最後檢查公告：2026/12/27（日） 05:20"); await expect(foot).toContainText("最後更新資料："); await expect(foot.locator(".warn")).toHaveCount(0);
  await checked(page, "2026-12-25T09:59:00+08:00"); await page.reload(); await expect(page.locator(".panel-scroll > .notice-line")).toContainText("超過 48 小時");
  await checked(page, null); await page.reload(); await expect(foot).toContainText("最後更新資料："); await expect(foot).not.toContainText("最後檢查公告");
});
test("sitemap 列出主要頁面和活動；合併過的舊活動網址會轉到現在的", async ({ page, request }) => {
  const x = await (await request.get("/sitemap.xml")).text(); for (const p of ["/check", "/events", "/about", "/events/2027-good-morning-taipei"]) expect(x).toContain(`https://road-condition.vercel.app${p}<`);
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://road-condition.vercel.app/sitemap.xml");
  await page.goto("/events/2027-05-15-be3494"); await expect(page).toHaveURL(/2027-05-29-be3494/); await expect(page.locator("main")).toContainText("原訂 2027/5/15");
  await page.goto("/events/2027-01-17-ab1172"); await expect(page.locator(".notice")).toContainText("日期待確認");
});
test("跨多天的封路兩邊都寫日期", async ({ page }) => { await page.goto("/?date=2026-12-31"); await expect(page.locator(".item", { hasText: "元旦升旗典禮設備搭建" }).locator(".when")).toHaveText("12/26 09:00 到 12/31 21:00"); });
test("關於頁的來源預設收合，不會太長", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/about"); expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(7500);
  await expect(page.locator("details.sources")).toHaveCount(3); await expect(page.locator("details.sources[open]")).toHaveCount(0); await page.getByText(/^政府機關（/).click(); await expect(page.locator("details.sources[open]")).toContainText("警察廣播電臺");
  await page.locator("main").getByRole("link", { name: "授權", exact: true }).click(); await expect(page).toHaveURL(/licenses/); await expect(page.getByText(/政府資料開放授權條款/).first()).toBeVisible();
});
test("資料載入失敗時不會說沒有封路，並可重試", async ({ page }) => {
  await page.route("**/data/closures/north/open.json", (r) => r.abort());
  await page.goto("/"); await expect(page.getByRole("alert").filter({ hasText: "載入失敗" })).toBeVisible(); await expect(count(page)).toHaveCount(0);
  await page.unroute("**/data/closures/north/open.json"); await page.getByRole("button", { name: "重新載入" }).click();
  await expect(count(page)).toBeVisible();
});
test("底圖壞掉時清單仍可用", async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("/?date=2026-12-31"); await expect(page.locator(".item").first()).toBeVisible(); await mapReady(page); await expect(page.locator(".base-note")).toContainText("底圖暫時無法載入，封路位置仍可查看");
});
test("手機抽屜：拖把手展開，拖地圖不影響抽屜", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?date=2026-12-31"); await mapReady(page);
  const m = (await page.locator(".map-area").boundingBox())!;
  await page.mouse.move(m.x + 150, m.y + 100); await page.mouse.down(); await page.mouse.move(m.x + 150, m.y + 30, { steps: 4 }); await page.mouse.up();
  await expect(page.locator(".map-page")).toHaveAttribute("data-snap", "half");
  const h = (await page.locator(".handle").boundingBox())!, x = h.x + h.width / 2, y = h.y + h.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 120, { steps: 5 }); await page.mouse.up();
  await expect(page.locator(".map-page")).toHaveAttribute("data-snap", "full");
});
for (const width of [360, 390, 768, 1440]) test(`寬度 ${width}：沒有橫向溢出、console 沒有錯誤`, async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: width < 768 ? 780 : 900 });
  const shots: [string, string][] = [["/?date=2026-12-31", "map"], ["/?date=2027-01-23&event=2027-good-morning-taipei", "map-open"], ["/events?tab=past", "events"], ["/events?tab=past&view=month&month=2026-11", "month"], ["/events/2027-good-morning-taipei", "event"], ["/about", "about"]];
  for (const [url, name] of shots) {
    await page.goto(url);
    if (await page.locator(".map").count()) { await mapReady(page); await page.waitForTimeout(1500); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), url).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/${name}-${width}.png`, fullPage: !name.startsWith("map") });
  }
  expect(errors).toEqual([]);
});
test("即時封閉只在日期從今天開始時出現，清單和地圖都有", async ({ page }) => {
  await live(page, { state: "ok", dataAt: "2026-12-27T09:52:00+08:00", items: [{ id: "live-1", title: "台7線 48K+0~50K+0 道路封閉", area: "桃園市 復興區", reason: "<b>邊坡落石</b>", kind: "阻斷", start: "2026-12-26T17:00:00+08:00", end: "2026-12-27T18:00:00+08:00", updatedAt: "2026-12-27T09:40:00+08:00", point: [121.4, 24.72] }] }, { ...quiet, items: [{ id: "pbs-9", title: "台9甲線 坍方或土石", area: "新店分局", reason: "台9甲線坍方", kind: "沒有寫明是否封閉", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point: null }] });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/"); const box = page.getByRole("region", { name: "即時狀況" });
  // 首頁先看到封路清單，即時狀況收成一行並寫出則數；省道封閉在主要清單裡
  await expect(box.locator("summary")).toContainText("省道封閉 1 項，坍方 1 則"); const row = page.locator(".items > #c-live-1"); await expect(row).toBeVisible(); await expect(row).toContainText("公告沒寫"); await expect(row).toContainText("道路全線封閉，請勿前往"); await expect(row.locator(".tag-live")).toHaveText("即時"); await page.goto("/?date=2026-12-27"); await box.locator("summary").click();
  await expect(box).toContainText("即時資料，未經人工確認"); await expect(box).toContainText("最新示警時間 09:52"); await expect(box).toContainText("警廣最新一則通報 09:50"); await box.getByRole("button", { name: /台9甲線/ }).click(); await expect(box).toContainText("現在可能已經排除"); await expect(box).toContainText("沒有座標，地圖上沒有標示"); await expect(row).toContainText("12/26 17:00 到 12/27 18:00"); await expect(box).toContainText("水門：即時狀態目前無法取得");
  await row.getByRole("button", { name: /台7線/ }).click(); await expect(page).toHaveURL(/id=live-1/); await expect(row).toContainText("<b>邊坡落石</b>"); await expect(row).toContainText("地圖只標大約地點"); await expect(row).toContainText("未經人工確認");
  await mapReady(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/live-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/shots/live-390.png" }); await page.setViewportSize({ width: 1440, height: 900 });
  await dates(page); await page.getByRole("button", { name: "一週", exact: true }).click(); await expect(box).toHaveCount(1); await page.goto("/?date=2026-12-28"); await expect(count(page)).toBeVisible(); await expect(box).toHaveCount(0);
});
test("涵蓋等級跟著最新的抓取紀錄變；讀不到時用建置時的結果", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const level = page.locator(".level"), at = "2026-12-27T05:20:00+08:00", status = (ok: Record<string, string>) => page.route("**/api/status", (r) => r.fulfill({ json: { at, reach: { at, ok } } }));
  await page.route("**/api/status", (r) => r.abort()); await page.goto("/?city=taipei"); await expect(level).toContainText("每天檢查");
  await status({ khtraffic: "2026-12-26T22:05:00+08:00" }); await page.goto("/?city=kaohsiung"); await expect(level).toContainText("部分收集"); await page.goto("/?city=hualien"); await expect(level).toContainText("基本"); await expect(level).toContainText("地方公告目前抓不到");
  await page.goto("/about"); const row = (n: string) => page.locator(".levels tbody tr", { hasText: n }); await expect(row("高雄市")).toContainText("12/26 22:05"); await expect(row("高雄市")).toContainText("部分收集"); await expect(row("花蓮縣")).toContainText("沒有成功過"); await expect(row("花蓮縣")).toContainText("地方公告目前抓不到");
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.locator(".table-wrap", { has: page.locator(".levels") }).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});
test("即時資料抓不到或過舊：明白說無法取得，一般封路照常顯示", async ({ page }) => {
  const box = page.getByRole("region", { name: "即時狀況" });
  await live(page, { state: "unavailable" }); await page.goto("/"); await expect(box.locator("summary")).toContainText("部分資料目前無法取得"); await expect(box).toContainText("目前無法取得，不代表沒有封閉"); await expect(box).not.toContainText("沒有發布中的封閉"); await expect(box).toContainText("沒有坍方或道路中斷的通報"); await expect(count(page)).toBeVisible();
  await live(page, { state: "ok", dataAt: "2026-12-27T07:00:00+08:00", items: [] }); await page.reload(); await expect(box).toContainText("目前無法取得，不代表沒有封閉");
  // 省道看檢查時間：很久沒有新示警是正常的，檢查時間太舊才是無法取得
  await live(page, { ...quiet, dataAt: "2026-12-27T04:10:00+08:00", fetchedAt: "2026-12-27T09:58:00+08:00" }); await page.reload(); await expect(box).toContainText("省道：沒有發布中的封閉"); await expect(box).toContainText("檢查時間 09:58，最新示警時間 04:10");
  await live(page, { ...quiet, fetchedAt: "2026-12-27T08:55:00+08:00" }); await page.reload(); await expect(box).toContainText("目前無法取得，不代表沒有封閉");
  await live(page, quiet, { state: "unavailable" }); await page.reload(); await expect(box).toContainText("坍方通報沒有即時接入，山區出發前請查公路局路況"); await expect(box).not.toContainText("無法取得，不代表沒有坍方"); await expect(box.locator("summary")).not.toContainText("無法取得"); await expect(page.locator(".panel .warn")).toHaveCount(0); await expect(box).not.toContainText("沒有坍方或道路中斷的通報"); await expect(box).toContainText("省道：沒有發布中的封閉");
  // 由台灣的電腦轉送：45 分鐘內寫抓取時間，之後標過時，超過 3 小時不顯示；TDX 備援要寫清楚範圍
  await live(page, quiet, { ...quiet, via: "relay", fetchedAt: "2026-12-27T09:40:00+08:00" }); await page.reload(); await expect(box).toContainText("抓取時間 09:40"); await expect(box).not.toContainText("過時");
  await live(page, quiet, { ...quiet, via: "relay", fetchedAt: "2026-12-27T08:30:00+08:00" }); await page.reload(); await expect(box).toContainText("資料可能已過時，這是 08:30 抓取的內容"); await expect(box).toContainText("沒有坍方或道路中斷的通報");
  await live(page, quiet, { ...quiet, via: "relay", fetchedAt: "2026-12-27T06:50:00+08:00" }); await page.reload(); await expect(box).toContainText("坍方通報沒有即時接入");
  await live(page, quiet, { ...quiet, via: "tdx", fetchedAt: "2026-12-27T09:40:00+08:00" }); await page.reload(); await expect(box).toContainText("改用 TDX 的省道通報"); await expect(box).toContainText("TDX 省道：沒有坍方");
  await page.route("**/api/live", (r) => r.abort()); await page.reload(); await expect(box).toContainText("目前無法取得，不代表沒有封閉");
});
test("關於頁可以回報錯誤", async ({ page }) => { await page.goto("/about"); const a = page.getByRole("link", { name: "到 GitHub 回報" }); await expect(a).toHaveAttribute("href", /github\.com\/Ethan1407\/Road-Condition\/issues\/new\?template=report\.yml/); await expect(a).toHaveAttribute("rel", /noopener/); });
test("過去活動列出封閉路段和時間，沒寫報名日期的顯示報名截止", async ({ page }) => {
  await page.goto("/events?tab=past&q=" + encodeURIComponent("長榮航空")); const row = page.locator(".event-list > li").first(); await row.getByText(/封閉路段（\d+ 段）/).click();
  await expect(row.locator(".event-roads li", { hasText: "堤頂大道（樂群一路" })).toContainText("10/25 05:30–08:30"); await page.screenshot({ path: "test-results/shots/past-roads.png" });
  await row.getByRole("link", { name: "看封路" }).click(); await expect(page.locator(".item", { hasText: "長榮航空馬拉松" })).toHaveCount(1); await mapReady(page); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/shots/past-map.png" });
  await page.goto("/events?reg=closed"); await expect(page.locator(".event-list > li").first()).toContainText("報名截止");
});
test("活動很多時先列 30 場，可以再顯示更多", async ({ page }) => {
  const many = Array.from({ length: 70 }, (_, i) => ({ id: `t-${i}`, name: `測試活動 ${i}`, sport: "running", startDate: "2026-11-01", venue: { name: "某地", city: "臺北市" }, distances: [], registration: {}, status: "scheduled", closureStatus: "not_announced", sources: [] }));
  await page.route("**/data/events/*.json", (r) => r.fulfill({ json: r.request().url().endsWith("2026-11.json") ? many : [] }));
  await page.goto("/events?tab=past"); const rows = page.locator(".event-list > li"); await expect(rows).toHaveCount(30); await expect(page.locator(".count")).toHaveText("70 場活動");
  await page.getByRole("button", { name: "再顯示 30 場（還有 40 場）" }).click(); await expect(rows).toHaveCount(60); await page.getByRole("button", { name: "再顯示 10 場（還有 10 場）" }).click(); await expect(rows).toHaveCount(70); await expect(page.getByRole("button", { name: /再顯示/ })).toHaveCount(0);
});
test("延期、還沒有新日期的活動：不寫活動已結束", async ({ page }) => {
  await page.goto("/events/2026-11-08-49042c"); await expect(page.locator("main")).toContainText("原訂日期沒有舉行"); await expect(page.locator("main")).not.toContainText("活動已結束");
});
test("關於頁寫出活動資料的完整度，也可以補充資料", async ({ page }) => {
  await page.goto("/about"); const h = page.getByRole("heading", { name: "活動資料的完整度" }); await expect(h).toBeVisible(); await expect(page.locator("#completeness ~ ul").first()).toContainText(/有起跑時間：\d+ 場，還缺 \d+ 場/);
  await expect(page.getByRole("link", { name: "到 GitHub 補充" })).toHaveAttribute("href", /template=event\.yml/);
});
test("今年還沒公布起跑時間的活動，另外寫出往年的時間和來源", async ({ page }) => {
  await page.goto("/events/2027-11-14-df34db"); const p = page.locator(".notice-line", { hasText: "2026 年這場活動" }); await expect(p).toContainText("06:15"); await expect(p).toContainText("只供參考"); await expect(p.getByRole("link")).toHaveAttribute("href", /^https/);
  await expect(page.locator("dt:text-is('起跑') + dd")).not.toContainText("06:15"); // 往年的時間不能寫成今年的
});
test("今年還沒公告的活動，寫出往年曾封閉的路段和來源", async ({ page }) => {
  await page.goto("/events/2027-09-12-8936b4"); const p = page.locator(".notice-line", { hasText: "往年曾封閉" }); await expect(p).toContainText("今年尚未公告"); await expect(p).toContainText("2026 年"); await expect(p.getByRole("link")).toHaveAttribute("href", /^https/);
  await page.goto("/?date=2027-09-12"); await expect(page.locator("[data-count], .list, main").first()).toBeVisible(); await expect(page.getByText("往年曾封閉")).toHaveCount(0);
});
test("360 寬：活動按鈕和各縣市來源表都不會超出畫面", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await page.clock.setFixedTime(new Date("2027-01-01T02:00:00Z")); await page.goto("/events"); await expect(page.locator(".event-list>li").first()).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll("main a, main button")].filter((e) => e.getBoundingClientRect().right > innerWidth).map((e) => e.textContent))).toEqual([]);
  await page.goto("/about"); expect(await page.locator(".table-wrap:has(.levels)").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});
