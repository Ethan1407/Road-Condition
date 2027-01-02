import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { SITE_HOST, UMAMI_ORIGIN } from "../src/lib/config.ts";

const quiet = { state: "ok", dataAt: "2026-12-27T09:50:00+08:00", items: [] };
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-27T02:00:00Z")); await page.route("**/api/live", (r) => r.fulfill({ json: { roads: quiet, radio: { state: "unavailable" } } })); await page.route("**/api/status", (r) => r.fulfill({ json: { at: "2026-12-27T05:20:00+08:00" } })); });
const PAGES = ["/", "/check", "/events", "/events/2027-good-morning-taipei", "/about", "/privacy", "/terms", "/licenses", "/changes", "/not-exist"];
/** 超出畫面寬度的元素。可以自己左右捲的表格和地圖裡的東西不算 */
const over = (page: Page) => page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".map,.table-wrap,.skip,.sr") && getComputedStyle(e).visibility !== "hidden"; }).slice(0, 4).map((e) => `${e.tagName}.${String(e.className).slice(0, 30)}「${(e.textContent ?? "").slice(0, 20)}」`));

test("每一頁都有隱私、聲明、回報和資料時間；手機上方看得到網站名稱，點了回首頁", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const u of PAGES) {
    await page.goto(u); const foot = page.locator(".foot-links:visible"); await expect(foot, u).toHaveCount(1); for (const [n, h] of [["隱私", "/privacy"], ["聲明", "/terms"]] as const) await expect(foot.getByRole("link", { name: n }), u).toHaveAttribute("href", h); await expect(foot.getByRole("link", { name: "回報錯誤" })).toHaveAttribute("href", /^https:\/\/github\.com\//);
    await expect(page.locator("body"), u).toContainText("非官方網站，出發前請以公告和現場為準"); const brand = page.locator(".brand-bar:visible,.map-brand:visible"); await expect(brand, u).toHaveText("避封港"); await expect(brand).toHaveAttribute("href", "/"); await expect(page.locator("body"), u).toContainText(/最後更新資料|資料更新|路線檢查/);
  }
  await page.locator(".brand-bar").click(); await expect(page).toHaveURL(/3105\/$/); await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("隱私頁寫的和實際連線一致：每一頁只連到自己和底圖，不用 Cookie", async ({ page, context }) => {
  const hosts = new Set<string>(); page.on("request", (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol)) hosts.add(u.host); });
  for (const u of PAGES) { await page.goto(u); await page.waitForTimeout(700); } expect([...hosts].sort()).toEqual(["localhost:3105", "tiles.openfreemap.org"]); expect(await context.cookies()).toEqual([]);
  await page.goto("/privacy"); for (const t of ["Vercel", "OpenFreeMap", "Umami", "GPX", "未經律師審閱"]) await expect(page.locator("main")).toContainText(t); await page.goto("/terms"); await expect(page.locator("main")).toContainText("未經律師審閱");
});
test("停用統計後不再載入；統計連不到時網站照常", async ({ page }) => {
  const hits: string[] = []; await page.route(`${UMAMI_ORIGIN}/**`, (r) => { hits.push(r.request().url()); return r.abort(); });
  await page.route(`https://${SITE_HOST}/**`, async (r) => { const u = new URL(r.request().url()); if (u.pathname.startsWith("/api/")) return r.fallback(); await r.fulfill({ response: await r.fetch({ url: `http://localhost:3105${u.pathname}${u.search}` }) }).catch(() => { /* 換頁時中斷 */ }); });
  const site = `https://${SITE_HOST}`, errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); await page.goto(`${site}/events`); await expect.poll(() => hits.length).toBe(1); await expect(page.locator(".count")).toContainText("場活動"); expect(errors).toEqual([]);
  await page.goto(`${site}/privacy`); await expect.poll(() => hits.length).toBe(2); const off = page.getByRole("button", { name: "不要統計我的瀏覽" }); await off.click(); await expect(off).toHaveAttribute("aria-pressed", "true"); await page.goto(`${site}/events`); await page.waitForTimeout(800); expect(hits).toHaveLength(2);
});
test("每筆封路和活動都能回報，只帶標題、編號和網址", async ({ page }) => {
  await page.goto("/?range=half&city=taipei&type=race"); const item = page.locator(".item", { hasText: "早安臺北" }); await item.getByRole("button").first().click(); const q = new URL((await item.getByRole("link", { name: /回報這筆有誤/ }).getAttribute("href"))!).searchParams; expect(q.get("title")).toContain("早安臺北"); expect(q.get("what")).toContain("2027-01-23-good-morning-taipei"); expect(q.get("what")).not.toMatch(/range|city|type/);
  await page.goto("/events/2027-good-morning-taipei"); expect(await page.getByRole("link", { name: /回報這筆有誤/ }).getAttribute("href")).toContain("2027-good-morning-taipei");
});
test("找不到頁面：說明通用，附地圖、活動和路線檢查", async ({ page }) => {
  expect((await page.goto("/no/such/page"))!.status()).toBe(404); const m = page.locator("main"); await expect(m).toContainText("找不到這個頁面"); await expect(m).not.toContainText("活動可能已移除"); for (const h of ["/", "/events", "/check"]) await expect(m.locator(`a[href="${h}"]`)).toBeVisible();
});
test("即時介面加參數會轉到沒有參數的網址", async ({ request }) => { for (const p of ["/api/live", "/api/status"]) { const r = await request.get(`${p}?cachebust=${Date.now()}`, { maxRedirects: 0 }); expect(r.status()).toBe(308); expect(new URL(r.headers().location!, "http://localhost:3105").pathname + new URL(r.headers().location!, "http://localhost:3105").search).toBe(p); } });
test("security.txt 和授權全文打得開；正式檔案沒有 source map", async ({ request }) => {
  expect(await (await request.get("/.well-known/security.txt")).text()).toContain("Contact: https://"); const l = await (await request.get("/licenses.txt")).text(); for (const n of ["maplibre-gl", "react", "taiwan-atlas"]) expect(l).toContain(n);
  const js = fs.readdirSync(".next/static", { recursive: true, encoding: "utf8" }); expect(js.filter((f) => f.endsWith(".map"))).toEqual([]);
});
test("活動頁：「全部」在最前面，搜尋和篩選同一排，手機一眼看得到兩場", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/events"); await expect(page.locator(".count")).toContainText("場活動"); await expect(page.locator(".sports .chip").first()).toHaveText("全部");
  const y = async (s: string) => (await page.locator(s).first().boundingBox())!; expect(Math.abs((await y(".search input")).y - (await y(".filter-toggle")).y)).toBeLessThan(3); const second = (await page.locator(".event-list > li").nth(1).boundingBox())!, nav = (await page.locator(".top").boundingBox())!; expect(second.y + second.height).toBeLessThanOrEqual(nav.y);
});
test("長標題最多兩行，看得到重點", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/?range=half"); await expect(page.locator(".count")).toContainText("查到"); for (const g of await page.locator(".group summary").all()) await g.click();
  const rows = await page.locator(".item:not([data-open]) h2 .name").evaluateAll((l) => l.map((e) => Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)))); expect(Math.max(...rows)).toBe(2); expect(rows.filter((n) => n > 2)).toEqual([]);
});
test("看半年：今天和未來 7 天在最前面，之後的另外列", async ({ page }) => {
  await page.goto("/"); await expect(page.locator(".span-head").first()).toContainText("今天和未來 7 天"); await expect(page.locator(".span-head").nth(1)).toContainText("之後"); const n = Number(/(\d+) 項/.exec((await page.locator(".count").textContent())!)![1]); expect(await page.locator(".panel .items > .item[id^=c-]").count()).toBe(n);
});
test("沒有結果時說明原因和下一步", async ({ page }) => {
  await page.goto("/?city=lienchiang"); await expect(page.locator(".next-step")).toBeVisible(); await page.goto("/?city=lienchiang&type=floodgate"); await page.locator(".next-step").getByRole("button").click(); await expect(page.locator(".count")).toContainText("全台查到");
  await page.goto("/events?q=沒有這種活動"); await page.locator(".next-step").getByRole("button", { name: "清除篩選" }).click(); await expect(page.locator(".count")).toContainText("場活動");
});
test("活動頁有結構化資料、分享標題有名稱和日期；每頁標題和說明不重複", async ({ page }) => {
  await page.goto("/events/2027-good-morning-taipei"); const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as Record<string, string>; expect(ld["@type"]).toBe("Event"); expect(ld.startDate).toMatch(/^2027-01-23/); await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /早安.*2027/);
  const seen: string[] = []; for (const u of PAGES.slice(0, -1)) { await page.goto(u); seen.push(await page.title(), (await page.locator("meta[name=description]").getAttribute("content"))!); } expect(new Set(seen).size).toBe(seen.length);
  await page.goto("/?date=2027-01-23&city=taipei"); await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /vercel\.app\/?$/);
});
for (const [w, h] of [[320, 640], [360, 740], [430, 932], [768, 1024], [1280, 800], [1440, 900], [844, 390]] as const) test(`${w}×${h}：每一頁都沒有超出畫面`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); for (const u of PAGES) { await page.goto(u); await page.waitForTimeout(500); expect(await over(page), u).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth), u).toBeLessThanOrEqual(w); }
});
test("文字放大到 200%：沒有超出畫面，主要按鈕還能用", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // 瀏覽器放大 200% 等於寬度減半
  await page.setViewportSize({ width: 640, height: 450 }); for (const u of PAGES) { await page.goto(u); await page.waitForTimeout(400); expect(await over(page), u).toEqual([]); }
  await page.setViewportSize({ width: 390, height: 844 }); for (const u of PAGES.slice(2)) { await page.goto(u); await page.addStyleTag({ content: "html{-webkit-text-size-adjust:200%}body{font-size:32px}" }); await page.waitForTimeout(300); expect(await page.evaluate(() => document.documentElement.scrollWidth), u).toBeLessThanOrEqual(391); }
});
test.describe("用現在的時間", () => {
  const real = async (page: Page) => { await page.clock.setFixedTime(new Date()); const data: string[] = []; page.on("request", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/data/")) data.push(u.pathname); }); return data; };
  test("看半年只抓一個封路檔；選縣市和改日期不用再抓", async ({ page }) => { const data = await real(page); await page.goto("/"); await expect(page.locator(".count")).toContainText("查到"); expect(data.filter((u) => u.includes("/closures/"))).toEqual(["/data/closures/soon.json"]); await page.getByRole("combobox", { name: "縣市" }).selectOption("臺北市").catch(() => {}); await page.goto("/?city=taipei&range=month"); await expect(page.locator(".count")).toContainText(/查到/); expect(data.filter((u) => /\/closures\/[a-z]+\//.test(u))).toEqual([]); });
  test("合併檔抓不到就改抓月份檔，結果一樣", async ({ page }) => { const data = await real(page); await page.goto("/"); await expect(page.locator(".count")).toContainText("查到"); const was = await page.locator(".count").textContent(); await page.route("**/closures/soon.json", (r) => r.fulfill({ status: 404, body: "" })); await page.reload(); await expect(page.locator(".count")).toHaveText(was!); expect(data.filter((u) => /\/closures\/[a-z]+\//.test(u)).length).toBeGreaterThan(3); });
});
test("縣市標籤的點擊範圍至少 44×44，而且不互相搶", async ({ page }) => {
  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    await page.setViewportSize({ width, height }); await page.goto("/"); await expect(page.locator(".county-tag:visible").first()).toBeVisible(); await page.waitForTimeout(1200);
    const boxes = await page.locator(".county-tag").evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, "::after"), n = (v: string) => parseFloat(v) || 0; return { name: e.textContent ?? "", l: r.left + n(a.left), t: r.top + n(a.top), r: r.right - n(a.right), b: r.bottom - n(a.bottom) }; }));
    expect(boxes.length).toBeGreaterThan(2);
    for (const b of boxes) { expect(b.b - b.t, b.name).toBeGreaterThanOrEqual(44); expect(b.r - b.l, b.name).toBeGreaterThanOrEqual(44); }
    const hit = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1).map((b) => `${a.name}／${b.name}`)); expect(hit).toEqual([]);
  }
});
test("頁首的程式真的有執行：深淺色和先抓資料", async ({ page }) => {
  const bad: string[] = []; page.on("pageerror", (e) => bad.push(e.message)); await page.emulateMedia({ colorScheme: "dark" }); await page.route("**/_next/static/**/*.js", (r) => r.abort()); // 擋掉網站程式，只剩頁首那一段
  const got = page.waitForRequest("**/data/closures/soon.json"); await page.goto("/"); await got; await expect(page.locator("html")).toHaveAttribute("data-theme", "dark"); expect(bad).toEqual([]);
});
test("只用鍵盤：能跳過地圖、打開一筆封路，焦點一直看得見", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/"); await expect(page.locator(".county-tag:visible").first()).toBeVisible();
  for (const s of await page.locator(".skip").all()) expect(await s.evaluate((e) => getComputedStyle(e).clipPath)).toBe("inset(50%)"); expect(await page.evaluate(() => { const r = document.querySelector(".brand")!.getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".brand"); })).toBe(true); // 平常看不到，也不能蓋住網站名稱
  const at = () => page.evaluate(() => { const e = document.activeElement!, s = getComputedStyle(e); return { text: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim(), ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 }; });
  const seen: string[] = []; for (let i = 0; i < 34; i++) { await page.keyboard.press("Tab"); const a = await at(); expect(a.ring, a.text).toBe(true); seen.push(a.text); } expect(seen.join("、")).toContain("地圖資料來源"); expect(seen.join("、")).not.toMatch(/Toggle|Zoom/);
  const skip = page.getByRole("link", { name: "跳過地圖，到封路清單" }); await skip.focus(); await page.keyboard.press("Enter"); await expect(page.locator("#list")).toBeFocused(); await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement!.closest("#list"))).toBe(true);
  await page.locator("#list .item h2 button").first().focus(); await page.keyboard.press("Enter"); await expect(page.locator(".item[data-open]")).toHaveCount(1); await page.keyboard.press("Enter"); await expect(page.locator(".item[data-open]")).toHaveCount(0);
});
test("返回鍵：離開再回來，還是剛才打開的那一筆；外部連結另開分頁", async ({ page }) => {
  await page.goto("/"); const b = page.locator("#list .item h2 button").first(); await b.click(); await expect(page).toHaveURL(/id=/); const url = page.url(); await page.goto("/events"); await page.goBack(); await expect(page).toHaveURL(url); await expect(page.locator(".item[data-open]")).toHaveCount(1);
  for (const u of ["/", "/check", "/events", "/about", "/licenses"]) { await page.goto(u); const bad = await page.locator('main a[href^="http"], footer a[href^="http"]').evaluateAll((els) => els.filter((e) => !e.closest(".maplibregl-map") && !(e.getAttribute("target") === "_blank" && /noopener|noreferrer/.test(e.getAttribute("rel") ?? ""))).map((e) => e.getAttribute("href"))); expect(bad, u).toEqual([]); }
});
test("重複瀏覽不會一直詢問伺服器：資料 5 分鐘、圖示 1 天，地圖 worker 網址有版本", async ({ page, request }) => {
  const age = async (u: string) => (await request.get(u)).headers()["cache-control"]; expect(await age("/data/index.json")).toBe("public, max-age=300"); expect(await age("/data/closures/soon.json")).toBe("public, max-age=300"); expect(await age("/icon.svg")).toBe("public, max-age=86400");
  const all: string[] = []; page.on("request", (r) => all.push(new URL(r.url()).pathname + new URL(r.url()).search)); await page.goto("/"); await expect(page.locator(".county-tag:visible").first()).toBeVisible(); const w = all.find((u) => u.includes("maplibre-gl-worker"))!; expect(w).toMatch(/^\/maplibre\/\d+\.\d+\.\d+\/maplibre-gl-worker\.mjs$/); expect(await age(w)).toContain("immutable");
  all.length = 0; await page.goto("/events"); await page.waitForTimeout(1500); expect(all.filter((u) => u.includes("_rsc"))).toEqual([]);
});
test("選明天：不把即時封閉算進清單，但公告到明天還沒解除的要提醒", async ({ page }) => {
  const item = (id: string, end: string | null) => ({ id, title: `台14甲線 ${id}`, area: "南投縣 仁愛鄉", county: "nantou", reason: "預警性封閉", kind: "預警性封閉", start: "2026-12-27T17:00:00+08:00", end, updatedAt: "2026-12-27T09:40:00+08:00", point: [121.28, 24.14] });
  await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "ok", dataAt: "2026-12-27T09:52:00+08:00", items: [item("live-1", "2026-12-28T11:00:00+08:00"), item("live-2", "2026-12-27T23:00:00+08:00"), item("live-3", null)] }, radio: { state: "unavailable" } } }));
  await page.goto("/?date=2026-12-28&city=nantou"); const w = page.locator(".warn", { hasText: "公告到這一天還沒解除" }); await expect(w).toContainText("台14甲線 live-1（到 12/28 11:00）"); await expect(w).not.toContainText("live-2"); await expect(w).not.toContainText("live-3"); await expect(page.locator("#c-live-1")).toHaveCount(0);
  await w.getByRole("button", { name: "看今天的封路" }).click(); await expect(page.locator("#c-live-1")).toBeVisible(); await expect(w).toHaveCount(0);
  await page.goto("/?date=2026-12-29&city=nantou"); await expect(page.locator(".count")).toBeVisible(); await expect(w).toHaveCount(0); await page.goto("/?date=2026-12-28&city=taipei"); await expect(page.locator(".count")).toBeVisible(); await expect(w).toHaveCount(0);
});
test("全部同時失敗：不說沒有封路，也不讓人以為可以騎", async ({ page }) => {
  await page.route("**/data/**", (r) => r.abort()); await page.route("**/api/**", (r) => r.fulfill({ status: 500, body: "" })); await page.route("https://**", (r) => r.abort());
  for (const u of ["/", "/?date=2026-12-28", "/events", "/check"]) { await page.goto(u); await page.waitForTimeout(1500); const t = await page.locator("body").innerText(); expect(t, u).not.toMatch(/沒有查到已公告|查到 0|可以放心|都沒有封路/); if (u === "/events") await expect(page.getByText(/\d+ 場活動/)).toBeVisible(); /* 活動清單建置時就在頁面裡 */ else if (u !== "/check") await expect(page.getByRole("alert").filter({ hasText: /失敗|無法/ }).first(), u).toBeVisible(); }
  await page.goto("/"); await expect(page.getByText("無法判斷有沒有封路")).toBeVisible(); await expect(page.getByText("省道即時封閉目前無法取得")).toBeVisible();
});
test("直接打開即時封閉的連結：即時資料晚到也會捲到那一筆", async ({ page }) => {
  await page.route("**/api/live", async (r) => { await new Promise((d) => setTimeout(d, 2500)); await r.fulfill({ json: { roads: { state: "ok", dataAt: "2026-12-27T09:52:00+08:00", items: [{ id: "live-1", title: "台14甲線 測試", area: "南投縣 仁愛鄉", county: "nantou", reason: "預警性封閉", kind: "預警性封閉", start: "2026-12-27T17:00:00+08:00", end: "2026-12-28T11:00:00+08:00", updatedAt: "2026-12-27T09:40:00+08:00", point: [121.28, 24.14] }] }, radio: { state: "unavailable" } } }); });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/?date=2026-12-27&id=live-1"); const row = page.locator("#c-live-1"); await expect(row).toHaveAttribute("data-open", "true"); await expect(row.locator("h2")).toBeInViewport();
});
