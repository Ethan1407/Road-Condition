import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [] }, radio: { state: "unavailable" } } })); await page.goto("/check"); });
const input = (page: Page) => page.locator("input[type=file]");
const real = (page: Page, name: string) => input(page).setInputFiles(`tests/fixtures/${name}.gpx`);
const text = (page: Page, body: string, name = "x.gpx") => input(page).setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(body) });
const gpx = (segs: [number, number][][], name = "") => `<gpx><trk><name>${name}</name>${segs.map((s) => `<trkseg>${s.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join("")}</trkseg>`).join("")}</trk></gpx>`;
const when = async (page: Page, date: string, time: string) => { await page.getByLabel("日期", { exact: true }).fill(date); await page.getByLabel("出發", { exact: true }).fill(time); };
const mapReady = (page: Page) => expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 });

test("會遇到：里程、時間、原因和來源都有", async ({ page }) => {
  await when(page, "2026-12-01", "07:00"); await real(page, "test-yuanshan");
  const c = page.locator(".conflict.hit"); await expect(c).toHaveCount(1);
  await expect(c).toContainText("圓山觀景台"); await expect(c).toContainText(/第 4\.5 到 6\.3 公里/); await expect(c).toContainText("你大約 07:12"); await expect(c).toContainText("12/2 18:00");
  await expect(c.locator(".sources-of a").first()).toHaveAttribute("rel", /noopener/);
  await when(page, "2026-12-03", "07:00"); await expect(page.locator(".none")).toHaveText("目前沒有查到已公告的封路");
  await expect(page.locator(".outcome")).toContainText("封路資料更新"); await expect(page.locator("body")).not.toContainText(/暢通|安全/);
});
test("請確認：去回分成兩組，改出發時間後部分變成時間錯開", async ({ page }) => {
  await when(page, "2027-01-23", "06:00"); await real(page, "test-riverside");
  await expect(page.locator(".conflicts > .conflict.confirm")).toHaveCount(2); await expect(page.locator(".conflict").first()).toContainText("主辦單位公布，尚無政府公告");
  await page.locator(".conflict summary").first().click(); await expect(page.locator(".legs").first().locator("li")).toHaveCount(10);
  await page.getByLabel("出發", { exact: true }).fill("08:15"); await expect(page.locator(".clear > summary")).toContainText("時間錯開 3 項");
  await page.getByLabel("出發", { exact: true }).fill("14:00"); await expect(page.locator(".none")).toContainText("依預估時間"); await expect(page.locator(".marker")).toHaveCount(0);
});
test("點清單或地圖標記會移動地圖，可用鍵盤操作", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await when(page, "2027-01-23", "06:00"); await real(page, "test-riverside"); await mapReady(page);
  const m = page.locator(".marker").first();
  /** 等地圖停下來再量，電腦忙的時候固定秒數會量到一半 */
  const still = async () => { let last = "", now = JSON.stringify(await m.boundingBox()); do { last = now; await page.waitForTimeout(400); now = JSON.stringify(await m.boundingBox()); } while (last !== now); return JSON.parse(now) as { x: number; y: number }; };
  await page.waitForTimeout(1200); const before = await still();
  await page.locator(".conflict summary").first().focus(); await page.keyboard.press("Enter");
  await page.locator(".legs button").first().focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500);
  const after = await still(); expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(50);
  await page.locator(".legend").waitFor(); await m.click(); await expect(page.locator("#conflict-1")).toBeInViewport();
});
test("GPX 不離開瀏覽器：沒有上傳、網址和儲存空間都沒有路線", async ({ page }) => {
  const sent: string[] = [], hosts = new Set<string>();
  page.context().on("request", (r) => { hosts.add(new URL(r.url()).host); if (r.method() !== "GET" || r.postData()) sent.push(`${r.method()} ${r.url()}`); if (/trkpt|25\.\d{3,}|121\.\d{3,}|test-riverside|大稻埕/.test(decodeURIComponent(r.url()))) sent.push(r.url()); });
  await real(page, "test-riverside"); await expect(page.locator(".summary")).toBeVisible(); await mapReady(page); await page.waitForTimeout(1500);
  expect(sent).toEqual([]); expect([...hosts].filter((h) => h && !/^(localhost:3105|tiles\.openfreemap\.org)$/.test(h))).toEqual([]);
  expect(new URL(page.url()).search).toBe(""); expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).toBe("[{},{}]");
  await expect(page.locator(".check-panel")).toContainText("不會上傳");
});
test("壞檔有看得懂的說明，之後還能選正確的檔案", async ({ page }) => {
  for (const [body, word] of [["", "空的"], ["<gpx><trk><trkseg>", "不完整"], ["hello", "不是 GPX"], ["<gpx><wpt lat='25' lon='121'/></gpx>", "沒有路線"]] as const) { await text(page, body); await expect(page.locator(".warn")).toContainText(word); }
  await input(page).setInputFiles({ name: "big.gpx", mimeType: "", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }); await expect(page.locator(".warn")).toContainText("10 MB");
  await real(page, "test-riverside"); await expect(page.locator(".summary")).toBeVisible(); await expect(page.locator(".warn")).toHaveCount(0);
});
test("選檔後立刻一直改日期、時間、均速和檔案，也會有最新的結果", async ({ page }) => {
  await when(page, "2027-01-23", "06:00"); await real(page, "test-yuanshan"); await real(page, "test-riverside");
  for (const [d, t] of [["2026-12-30", "05:00"], ["2027-01-10", "09:00"], ["2027-01-22", "10:00"], ["2027-01-23", "14:00"], ["2027-01-23", "06:00"]] as const) await when(page, d, t);
  await page.getByLabel(/均速/).fill("30"); await page.getByLabel(/均速/).fill("22");
  await expect(page.locator(".conflicts > .conflict.confirm")).toHaveCount(2, { timeout: 5000 }); await expect(page.locator(".file")).toContainText("公里"); await expect(page.locator(".file")).not.toContainText("讀取中");
});
test("檢查程式載入失敗時說明原因，按再試一次就好", async ({ page }) => {
  await page.addInitScript(() => { const W = window.Worker; let n = 0; window.Worker = class extends W { constructor(u: string | URL, o?: WorkerOptions) { if (!/maplibre/.test(String(u)) && n++ === 0) throw new Error("blocked"); super(u, o); } } as typeof Worker; });
  await page.goto("/check"); await real(page, "test-riverside"); await expect(page.locator(".warn")).toContainText("載入失敗"); await page.getByRole("button", { name: "再試一次" }).click(); await expect(page.locator(".summary")).toBeVisible();
});
test("檔案裡的文字不會被當成程式執行", async ({ page }) => {
  await text(page, gpx([[[25.03, 121.5], [25.031, 121.5]]], "&lt;img src=x onerror=&quot;window.hacked=1&quot;&gt;"));
  await expect(page.locator(".file")).toContainText("<img src=x"); expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});
test("超出範圍和軌跡中斷會寫明", async ({ page }) => {
  await text(page, gpx([[[24.70, 122.76], [24.705, 122.76], [24.71, 122.76]]])); await expect(page.locator(".none")).toContainText("都在台灣的縣市範圍外"); await expect(page.locator(".outcome")).not.toContainText("目前沒有查到");
  await text(page, gpx([[[25.03, 121.5], [25.035, 121.5]], [[25.06, 121.5], [25.065, 121.5]]])); await expect(page.locator(".outcome")).toContainText(/第 0\.6 公里處軌跡中斷，直線距離約 2\.8 公里/);
  const line = Array.from({ length: 60 }, (_, i): [number, number] => [25.13, 121.75 + i * 0.003]); await text(page, gpx([line])); await expect(page.locator(".outcome")).toContainText(/公里在海上或台灣以外，沒有封路資料/);
});
test("封路資料載入失敗時不下結論", async ({ page }) => {
  await page.route("**/data/closures/north/open.json", (r) => r.abort()); await real(page, "test-riverside");
  await expect(page.getByRole("alert").filter({ hasText: "無法判斷" })).toBeVisible(); await expect(page.locator(".summary")).toHaveCount(0);
  await page.unroute("**/data/closures/north/open.json"); await page.getByRole("button", { name: "重新載入" }).click(); await expect(page.locator(".summary")).toBeVisible();
});
test("不合理的均速會提示，不顯示舊結果", async ({ page }) => {
  await real(page, "test-riverside"); await expect(page.locator(".summary")).toBeVisible();
  await page.getByLabel(/均速/).fill("0"); await expect(page.locator(".warn")).toContainText("5 到 60"); await expect(page.locator(".summary")).toHaveCount(0);
});
test("可以拖放檔案；檔案選擇不限制類型（iOS）", async ({ page }) => {
  await expect(input(page)).not.toHaveAttribute("accept", /.*/);
  const dt = await page.evaluateHandle((b) => { const d = new DataTransfer(); d.items.add(new File([b], "a.gpx")); return d; }, gpx([[[25.03, 121.5], [25.031, 121.5]]], "拖放"));
  await page.locator(".drop").dispatchEvent("drop", { dataTransfer: dt }); await expect(page.locator(".file")).toContainText("拖放");
});
test("300 公里：CPU 降速 4 倍，2 秒內有結果，畫面不凍結", async ({ page }) => {
  // 地圖第一次繪製的停頓和路線長短無關，而且測試環境用軟體模擬顯示卡，所以這裡關掉地圖，只量比對
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) { return /webgl/.test(String(a[0])) ? null : get.apply(this, a); } as never; });
  await page.goto("/check");
  const pts: [number, number][] = []; for (let i = 0; i < 30_000; i++) { const row = Math.floor(i / 1000), x = i % 1000; pts.push([24.98 + row * 0.004, 121.45 + (row % 2 ? 999 - x : x) * 0.0001]); }
  const body = gpx([pts], "長路線"); await when(page, "2027-01-23", "06:00");
  const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // 在頁面裡計時，避免把測試工具傳檔的時間算進去
  await page.waitForTimeout(2500); // 選檔前地圖程式已先載入
  const r = await page.evaluate(async (b) => {
    const real = performance.now.bind(performance), d = new DataTransfer(); d.items.add(new File([b], "long.gpx"));
    const el = document.querySelector<HTMLInputElement>("input[type=file]")!; el.files = d.files;
    let worst = 0, last = real(), run = true; const loop = () => { const n = real(); worst = Math.max(worst, n - last); last = n; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    const t = real(); el.dispatchEvent(new Event("change", { bubbles: true }));
    while (!document.querySelector(".summary")) await new Promise((k) => requestAnimationFrame(k));
    const took = real() - t; await new Promise((k) => setTimeout(k, 1500)); run = false; return { took, worst };
  }, body);
  console.log("300 公里", r); await expect(page.locator(".file")).toContainText(/3\d\d\.\d 公里/);
  expect(r.took).toBeLessThan(2000); expect(r.worst).toBeLessThan(300);
});
for (const width of [360, 390, 768, 1440]) test(`路線檢查 寬度 ${width}：不溢出、沒有錯誤、觸控目標夠大`, async ({ page }) => {
  const errors: string[] = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: width < 768 ? 780 : 900 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0); await page.screenshot({ path: `test-results/shots/check-start-${width}.png` });
  await when(page, "2027-01-23", "06:00"); await real(page, "test-riverside"); await mapReady(page); await page.waitForTimeout(1500);
  expect(await overflow()).toBeLessThanOrEqual(0); await page.screenshot({ path: `test-results/shots/check-result-${width}.png` });
  await page.locator(".conflict summary").first().click();
  const small = await page.evaluate(() => [...document.querySelectorAll(".check-panel button, .check-panel summary, .check-panel input:not(.sr), .check-panel label.chip, .check-panel .links a")].filter((e) => { const b = e.getBoundingClientRect(); return b.height && b.height < 43.5; }).map((e) => e.textContent)); expect(small).toEqual([]);
  await page.screenshot({ path: `test-results/shots/check-open-${width}.png` });
  expect(errors).toEqual([]);
});
test("底圖圖磚卡住時，路線和封路標記照樣顯示", async ({ page }) => {
  await page.route(/tiles\.openfreemap\.org\/planet\/.+\.pbf/, () => { /* 不回應，模擬連線卡住 */ });
  await when(page, "2027-01-23", "06:00"); await real(page, "test-riverside");
  await mapReady(page); await expect(page.locator(".marker").first()).toBeVisible();
  await page.goto("/?date=2026-12-20"); await mapReady(page);
});
test("範例路線：不用檔案也能看結果，列出經過縣市和資料完整程度", async ({ page }) => {
  await page.getByRole("button", { name: /看範例路線/ }).click(); await expect(page.locator(".file")).toContainText("範例：仰德大道到新北投"); const c = page.locator(".route-counties"); await expect(c).toContainText(/臺北市 1\d\.\d 公里/); await expect(c).toContainText("每天檢查");
});
test("找最好的出發時間：預設這個週末每 30 分，點一格就套用，和單獨檢查的結果一致", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await real(page, "test-riverside"); await page.locator(".finder > summary").click(); const cells = page.locator(".cells td button"); await expect(cells).toHaveCount(26); await expect(page.locator(".top3 li")).toHaveCount(3); await expect(page.locator(".best")).not.toContainText(/安全|暢通|保證/);
  await page.getByLabel("從哪天").fill("2027-01-23"); await expect(page.locator(".cells")).toContainText("1/23"); const cell = page.getByRole("button", { name: /^週六 1\/23 06:00 出發/ }); await expect(cell).toContainText("2 處請確認"); await page.screenshot({ path: "test-results/shots/best-1440.png" });
  await cell.click(); await expect(page.getByLabel("日期", { exact: true })).toHaveValue("2027-01-23"); await expect(page.locator(".conflicts > .conflict.confirm")).toHaveCount(2); await expect(cell).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("最晚出發").fill("04:00"); await expect(page.locator(".best .warn")).toContainText("最晚出發"); await page.getByLabel("最晚出發").fill("06:00"); await page.getByLabel("比較幾天").selectOption("7"); await expect(cells).toHaveCount(21);
});
test("分享結果只有文字摘要：先看得到內容，沒有座標、檔名和起終點", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]); await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); }); await page.reload();
  await when(page, "2027-01-23", "06:00"); await real(page, "test-riverside"); const box = page.locator(".share-box"); await box.locator("summary").click(); const shown = (await box.locator("pre").textContent())!; await box.getByRole("button").click(); await expect(box).toContainText("已複製");
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(shown); expect(shown).toContain("2027/1/23（六） 06:00 出發"); expect(shown).toContain("請確認："); expect(shown).toContain("封路資料更新"); expect(shown).not.toMatch(/\d\.\d{3,}|gpx|test-riverside|大稻埕|公里/i);
});
test("今天出發：路線 300 公尺內的即時通報另外列出，不算進數量", async ({ page }) => {
  const at = (id: string, point: [number, number]) => ({ id, title: `通報 ${id}`, area: "", reason: "", kind: "", start: "2026-12-27T08:00:00+08:00", end: null, updatedAt: "2026-12-27T08:10:00+08:00", point, county: "taipei" });
  await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "unavailable" }, radio: { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [at("near", [121.502, 25.03]), at("far", [121.52, 25.03])] } } }));
  await page.reload(); await when(page, "2026-12-27", "07:00"); await text(page, gpx([[[25.03, 121.5], [25.035, 121.5]]])); const box = page.locator(".check-panel .live-box"); await expect(box).toContainText("路線附近有坍方通報"); await expect(box).toContainText("通報 near"); await expect(box).not.toContainText("通報 far"); await expect(box).toContainText("不是封閉範圍");
  await page.getByLabel("日期", { exact: true }).fill("2026-12-29"); await expect(box).toHaveCount(0);
});
test("300 公里、26 格：CPU 降速 4 倍，3 秒內算完", async ({ page }) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) { return /webgl/.test(String(a[0])) ? null : get.apply(this, a); } as never; });
  await page.goto("/check"); const pts: [number, number][] = []; for (let i = 0; i < 30_000; i++) { const row = Math.floor(i / 1000), x = i % 1000; pts.push([24.98 + row * 0.004, 121.45 + (row % 2 ? 999 - x : x) * 0.0001]); }
  await text(page, gpx([pts], "長路線")); await expect(page.locator(".summary")).toBeVisible({ timeout: 15_000 }); const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const ms = await page.evaluate(async () => { const t = performance.now.bind(performance), a = t(); document.querySelector<HTMLElement>(".finder > summary")!.click(); while (document.querySelectorAll(".cells td").length < 26) await new Promise((k) => requestAnimationFrame(k)); return t() - a; }); console.log("300 公里比較 26 格", Math.round(ms)); expect(ms).toBeLessThan(3000);
});
test("往年參考另外列，不算進結果，也不影響數量", async ({ page }) => {
  await when(page, "2027-09-12", "06:00"); await real(page, "test-yuanshan"); const past = page.locator(".past"); await expect(past).toContainText("Taipei City Run"); await expect(past).toContainText("2026 年曾封閉"); await expect(past).toContainText("沒有算進上面的結果");
  await expect(past.getByRole("link").first()).toHaveAttribute("rel", "noopener noreferrer"); await expect(page.locator(".conflict", { hasText: "Taipei City Run" })).toHaveCount(0); await expect(page.locator(".marker")).toHaveCount(await page.locator(".conflicts > .conflict:not(.clear)").count());
  await page.getByLabel("日期", { exact: true }).fill("2027-09-14"); await expect(page.locator(".summary")).toBeVisible(); await expect(past).toHaveCount(0);
});
