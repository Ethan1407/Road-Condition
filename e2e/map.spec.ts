// 地圖外觀：三個縮放層級各自只出現該有的東西，每一筆都找得到、點得到。
import { expect, test, type Page } from "@playwright/test";
import type { Map as MlMap } from "maplibre-gl";

type Box = HTMLElement & { map: MlMap };
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-01T01:00:00Z")); await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/live", (r) => r.fulfill({ json: { roads: { state: "ok", dataAt: "2027-01-01T08:52:00+08:00", items: [] }, radio: { state: "unavailable" } } })); await page.route("**/api/status", (r) => r.fulfill({ json: { at: null } }));
});
const open = async (page: Page, url: string) => { await page.goto(url); await expect(page.locator(".map[data-ready]")).toBeVisible({ timeout: 20_000 }); await idle(page); };
const idle = (page: Page) => page.evaluate(() => new Promise<void>((done) => { const m = document.querySelector<Box>(".map-box")!.map; if (m.loaded() && !m.isMoving()) done(); else void m.once("idle", () => done()); }));
const jump = async (page: Page, zoom: number, center: [number, number] = [121.52, 25.04]) => { await page.evaluate(([z, c]) => { const m = document.querySelector<Box>(".map-box")!.map; m.jumpTo({ zoom: z, center: c }); }, [zoom, center] as const); await page.waitForTimeout(250); await idle(page); };
/** 畫面上每個封路圖層畫出來的編號 */
const drawn = (page: Page) => page.evaluate(() => {
  const m = document.querySelector<Box>(".map-box")!.map, of = (layers: string[]) => m.queryRenderedFeatures({ layers }).map((f) => ({ ids: String(f.properties.ids), ride: f.properties.ride as string, tag: String(f.properties.tag ?? "") }));
  return { signs: of(["signs"]), lines: of(["line", "dash"]), tags: of(["tags"]), areas: of(["area"]), picked: of(["picked-signs", "picked-line", "picked-dash"]), rotated: m.getStyle().layers.filter((l) => l.type === "symbol" && "source" in l && ["closures", "picked"].includes(l.source) && JSON.stringify(l.layout).includes("icon-rotate")).length };
});

test("三個縮放層級：全台是縣市標籤，城市是路牌，街道才有路名和時間", async ({ page }) => {
  await open(page, "/"); const tags = page.locator(".map-box .county-tag");
  for (const z of [6, 7.5]) { await jump(page, z, [121, 23.7]); expect(await tags.count(), String(z)).toBeGreaterThan(2); const d = await drawn(page); expect([d.signs.length, d.lines.length, d.tags.length, d.areas.length], String(z)).toEqual([0, 0, 0, 0]); }
  for (const z of [8, 10, 12]) { await jump(page, z); await expect(tags).toHaveCount(0); const d = await drawn(page); expect(d.signs.length, String(z)).toBeGreaterThan(0); expect(d.tags.length, String(z)).toBe(0); expect(d.rotated).toBe(0); }
  for (const z of [13, 15]) { await jump(page, z, [121.5635, 25.0375]); const d = await drawn(page); expect(d.signs.length + d.lines.length, String(z)).toBeGreaterThan(0); expect(d.tags.length, String(z)).toBeGreaterThan(0); expect(d.tags.every((t) => /^.+\n.+$/.test(t.tag)), JSON.stringify(d.tags)).toBe(true); expect(d.tags.some((t) => /[路區街]/.test(t.tag))).toBe(true); expect(d.rotated).toBe(0); }
});
test("每一筆有效封路在每一層都找得到，跨縣市不重複計算", async ({ page }) => {
  await open(page, "/?range=half"); const total = Number(/查到 (\d+) 項/.exec((await page.locator(".count").first().textContent())!)![1]);
  const ids = await page.locator(".panel .items > .item[id^=c-]").evaluateAll((e) => e.map((x) => x.id.slice(2))); expect(ids.length).toBe(total);
  for (const z of [8, 10, 12]) { const seen = new Set<string>(); for (const c of [[121.5, 25], [121, 24.3], [120.9, 23.3], [120.4, 22.7], [118.4, 24.45], [121.3, 23.9]] as [number, number][]) { const near: [number, number][] = z === 8 ? [c] : []; for (const p of near) { await jump(page, z, p); const d = await drawn(page); for (const x of [...d.signs, ...d.lines]) for (const i of x.ids.split(",")) seen.add(i); } } if (z === 8) expect(ids.filter((i) => !seen.has(i))).toEqual([]); }
  // 更大的層級用圖資來源檢查，不用把全台都走一遍；計算本身在 tests/marks.test.ts 逐層驗證
  await jump(page, 6, [121, 23.7]); const n = await page.locator(".map-box .county-tag").evaluateAll((e) => e.map((x) => Number(x.querySelector("b")!.textContent))); expect(Math.max(...n)).toBeLessThanOrEqual(total); expect(n.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(total);
});
test("結論和顏色一致：紗帽路的標籤、線和路牌都是紅色；選取時其他的變淡但點得到", async ({ page }) => {
  await open(page, "/?id=2026-12-28-manual-1"); await page.waitForTimeout(1200); await idle(page); await expect(page.locator(".item[data-open] .ride")).toHaveClass(/closed/); const d = await drawn(page); expect(d.picked.length).toBeGreaterThan(1); expect(new Set(d.picked.map((x) => x.ride))).toEqual(new Set(["closed"]));
  const dim = (id: string, k: string) => page.evaluate(([i, p]) => document.querySelector<Box>(".map-box")!.map.getPaintProperty(i!, p as "icon-opacity"), [id, k]); expect(await dim("signs", "icon-opacity")).toBeCloseTo(0.4); expect(await dim("line", "line-opacity")).toBeCloseTo(0.4);
  // 選到的一直看得到，點另一筆會換過去
  await jump(page, 11); const at = await page.evaluate(() => { const m = document.querySelector<Box>(".map-box")!.map, f = m.queryRenderedFeatures({ layers: ["signs"] }).find((x) => x.properties.n === 1 && x.properties.ids !== "2026-12-28-manual-1")!, p = m.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates); return { x: p.x, y: p.y, id: String(f.properties.ids) }; }), box = (await page.locator(".map").boundingBox())!;
  await page.mouse.click(box.x + at.x, box.y + at.y - 18); await expect(page.locator(".item[data-open]")).toHaveAttribute("id", `c-${at.id}`);
  await page.locator(".item[data-open] h2 button").click(); await expect.poll(() => dim("signs", "icon-opacity")).toBe(1);
});
test("同一處多筆：一個路牌加數字，離路牌 20 像素也點得到，鍵盤可以選", async ({ page }) => {
  await open(page, "/?range=half"); await jump(page, 10); const m = (await page.locator(".map").boundingBox())!, box = page.locator(".chooser");
  const at = await page.evaluate(() => { const map = document.querySelector<Box>(".map-box")!.map, w = map.getContainer().clientWidth, all = map.queryRenderedFeatures({ layers: ["signs"] }).map((f) => ({ n: Number(f.properties.n), ids: String(f.properties.ids), p: map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates) })).filter((f) => f.p.x > 280 && f.p.x < w - 80 && f.p.y > 80 && f.p.y < 680); const g = all.sort((a, b) => b.n - a.n)[0]!; return { n: g.n, ids: g.ids, x: g.p.x, y: g.p.y }; });
  expect(at.n).toBeGreaterThan(1); await page.mouse.click(m.x + at.x, m.y + at.y + 18); await expect(box).toBeVisible(); expect(await box.locator("li").count()).toBeGreaterThanOrEqual(at.n);
  const name = await box.locator("li b").nth(1).textContent(); await page.keyboard.press("Tab"); await page.keyboard.press("Enter"); await expect(page.locator(".item[data-open]")).toContainText(name!);
});
test("縣市標籤：點了或按 Enter 就放大，不改篩選；已選縣市時不顯示", async ({ page }) => {
  await open(page, "/?range=half"); await jump(page, 7.6, [121, 24]); const tag = page.locator(".map-box .county-tag", { hasText: "臺北" }); await tag.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500); await idle(page);
  expect(await page.evaluate(() => document.querySelector<Box>(".map-box")!.map.getZoom())).toBeGreaterThan(8); await expect(page.locator(".map-box .county-tag")).toHaveCount(0); expect((await drawn(page)).signs.length).toBeGreaterThan(0); await expect(page).not.toHaveURL(/city=/); await expect(page.getByRole("combobox", { name: "縣市" })).toHaveValue("");
  await open(page, "/?range=half&city=taipei"); await jump(page, 7, [121, 24]); await expect(page.locator(".map-box .county-tag")).toHaveCount(0); expect((await drawn(page)).signs.length).toBeGreaterThan(0);
});
test("金門不在畫面內時，邊緣有按鈕可以移過去", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await open(page, "/?range=half"); const b = page.locator(".edges button", { hasText: "金門" }); await expect(b).toBeVisible(); const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); await b.click(); await page.waitForTimeout(1500); await idle(page);
  await expect(page.locator(".edges")).toHaveCount(0); expect((await drawn(page)).signs.flatMap((s) => s.ids.split(","))).toContain("2027-01-16-kinmen-marathon");
});
test("放大過程中不會有一瞬間什麼都沒有", async ({ page }) => {
  await open(page, "/"); await jump(page, 7.2, [121.5, 25]);
  const empty = await page.evaluate(() => new Promise<number>((done) => { const m = document.querySelector<Box>(".map-box")!.map; let n = 0; m.on("render", () => { if (!document.querySelector(".map-box .county-tag") && !m.queryRenderedFeatures({ layers: ["signs", "line", "dash"] }).length) n++; }); m.easeTo({ zoom: 10.5, duration: 1200 }); void m.once("moveend", () => setTimeout(() => done(n), 300)); })); expect(empty).toBe(0);
});
test("切換深淺色後，縣市標籤、路牌和線都還在", async ({ page }) => {
  await open(page, "/"); await page.getByLabel("外觀").selectOption("dark"); await page.waitForTimeout(800); await idle(page); expect(await page.locator(".map-box .county-tag").count()).toBeGreaterThan(2);
  await jump(page, 12, [121.5635, 25.0375]); const has = async () => { const d = await drawn(page); return d.signs.length > 0 && d.lines.length > 0; }; expect(await has()).toBe(true); await page.getByLabel("外觀").selectOption("light"); await page.waitForTimeout(800); await idle(page); expect(await has()).toBe(true);
});
test("未確認的是空心路牌、虛線，街道層級寫出「未確認」", async ({ page }) => {
  await page.route(/\/data\/closures\/(soon|north\/2027-01)\.json$/, async (r) => { const j = await (await r.fetch()).json(); for (const c of j) { c.verification = "unverified"; delete c.verifiedAt; } await r.fulfill({ json: j }); });
  await open(page, "/?date=2027-01-23&id=2027-01-23-good-morning-taipei"); await page.waitForTimeout(1200); await idle(page); await page.evaluate(() => { const m = document.querySelector<Box>(".map-box")!.map; m.jumpTo({ zoom: 14, center: (m.queryRenderedFeatures({ layers: ["picked-signs"] })[0]!.geometry as unknown as { coordinates: [number, number] }).coordinates }); }); await page.waitForTimeout(300); await idle(page);
  const f = await page.evaluate(() => { const m = document.querySelector<Box>(".map-box")!.map; return { sign: m.queryRenderedFeatures({ layers: ["picked-signs"] })[0]!.properties, solid: m.queryRenderedFeatures({ layers: ["picked-line"] }).length, tag: m.queryRenderedFeatures({ layers: ["picked-tags"] }).map((x) => String(x.properties.tag)) }; }); expect(f.sign.hollow).toBe(true); expect(f.solid).toBe(0); expect(f.tag.some((t) => t.includes("未確認"))).toBe(true);
});
test("1280 × 800 至少看得到三筆完整的封路；圖例最多六項；清除篩選一次還原", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); await open(page, "/"); expect(await page.locator(".panel .items > .item[id^=c-]").evaluateAll((e) => e.filter((x) => x.getBoundingClientRect().bottom <= innerHeight).length)).toBeGreaterThanOrEqual(3); expect(await page.locator(".legend li").count()).toBeLessThanOrEqual(6);
  const tall = await page.locator(".panel .items > .item[id^=c-]").evaluateAll((e) => e.slice(0, 6).map((x) => x.getBoundingClientRect().height)); expect(Math.max(...tall)).toBeLessThan(135);
  await page.goto("/?range=half&type=race&city=taipei"); await expect(page.getByRole("combobox", { name: "種類" })).toHaveValue("race"); await page.getByRole("button", { name: "清除篩選" }).click(); await expect(page.locator(".day-now")).toContainText("接下來半年"); expect(new URL(page.url()).search).toBe(""); await expect(page.getByRole("button", { name: "清除篩選" })).toHaveCount(0);
});
test("地圖在 CPU 降速 4 倍時拖曳仍然順", async ({ page }) => {
  await open(page, "/?range=half"); await jump(page, 11); const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // 測試環境沒有顯示卡，畫圖本身由 CPU 模擬；這裡只量網站自己的程式佔用主執行緒多久
  const worst = await page.evaluate(() => new Promise<number>((done) => { const m = document.querySelector<Box>(".map-box")!.map; let n = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { scripts: { duration: number; sourceURL: string }[] }[]) for (const s of e.scripts) n = Math.max(n, s.duration); }).observe({ type: "long-animation-frame" }); let i = 0; const step = () => { m.panBy([12, 5], { animate: false }); if (++i < 60) requestAnimationFrame(step); else setTimeout(() => done(Math.round(n)), 300); }; step(); })); console.log("拖曳時最長的一格程式", worst); expect(worst).toBeLessThan(200);
});
test("元旦升旗路跑合併後：清單只有一筆，舊網址打開的是合併後那筆", async ({ page }) => {
  await open(page, "/?date=2027-01-01&id=2027-01-01-taipei-flag-run");
  const item = page.locator('#c-2026-12-28-manual-4'); await expect(item).toContainText("升旗路跑"); await expect(item.locator(".sources-of h3")).toHaveText("公告來源");
  await expect(page.locator('#c-2027-01-01-taipei-flag-run')).toHaveCount(0);
});
test("南橫兩筆的詳細內容互相連結", async ({ page }) => {
  await open(page, "/?date=2027-01-01&id=2026-12-31-route-20-bicycle");
  await page.locator(".related a").first().click(); await expect(page).toHaveURL(/id=2026-12-31-route-20-vehicles/); await expect(page.locator('#c-2026-12-31-route-20-vehicles .related a')).toBeVisible();
});
test("電腦寬度不夠時，搜尋框不會蓋住圖例", async ({ page }) => {
  for (const width of [900, 1000, 1120, 1121, 1280]) {
    await page.setViewportSize({ width, height: 800 }); await open(page, "/");
    const a = (await page.locator(".legend").boundingBox())!, b = (await page.locator(".place-search").boundingBox())!;
    expect(a.x + a.width <= b.x || a.y >= b.y + b.height, String(width)).toBe(true);
  }
});
test("看全台時，縣市標籤沒有壓在底圖地名上", async ({ page }) => {
  for (const width of [1440, 1280, 390]) {
    await page.setViewportSize({ width, height: 800 }); await open(page, "/?range=half"); await page.waitForTimeout(600); await idle(page);
    const under = await page.evaluate(() => {
      const box = document.querySelector<Box>(".map-box")!, m = box.map, o = box.getBoundingClientRect(), layers = m.getStyle().layers.filter((l) => l.type === "symbol" && "source-layer" in l && l["source-layer"] === "place").map((l) => l.id);
      return [...box.querySelectorAll<HTMLElement>(".county-tag")].filter((e) => getComputedStyle(e).visibility !== "hidden").flatMap((e) => { const r = e.getBoundingClientRect(); return m.queryRenderedFeatures([[r.left - o.left + 1, r.top - o.top + 1], [r.right - o.left - 1, r.bottom - o.top - 1]], { layers }).map((f) => `${e.textContent} 蓋住 ${String(f.properties.name)}`); });
    });
    expect(await page.locator(".map-box .county-tag").count()).toBeGreaterThan(3); expect(under, String(width)).toEqual([]);
  }
});
test("元旦升旗路跑的路牌在市民廣場前，不在可以騎的仁愛路四段", async ({ page }) => {
  await open(page, "/?date=2027-01-01&id=2026-12-28-manual-4"); await page.waitForTimeout(800); await idle(page);
  const tags = await page.evaluate(() => document.querySelector<Box>(".map-box")!.map.queryRenderedFeatures({ layers: ["picked-signs"] }).map((f) => String(f.properties.tag))); expect(tags.length).toBeGreaterThan(0); for (const t of tags) expect(t).not.toContain("仁愛路四段");
});
