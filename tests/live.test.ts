import { describe, expect, it, vi } from "vitest";
import { liveSource, readCap, readFeed, twTime } from "../src/lib/live.ts";
import { freshLive, isAging, liveOn, type Live } from "../src/lib/live-types.ts";
import { ms } from "../src/lib/time.ts";

// 格式取自 2026-12-28 的真實示警，地點改成練習用
const NOW = ms("2026-12-28T10:10:00+08:00"), H = 3600_000;
const e = (n: string, o: Record<string, unknown> = {}, text = "桃園市 復興區 台7線 48K+0~50K+0。受損狀況/管制原因: 邊坡落石，雙向封閉。 ") => ({ id: `THB-Bobe_634_${n}_43613_20261228062457`, title: "道路封閉", updated: "2026-12-28T06:24:57+08:00", link: { "@href": `https://alerts.ncdr.nat.gov.tw/Capstorage/THB/2026/roadClose/${n}.cap` }, summary: { "@type": "html", "#text": text }, category: { "@term": "道路封閉" }, status: "Actual", msgType: "Alert", effective: "2026/12/27 下午 05:00:07", expires: "2026/12/28 下午 06:00:00", ...o });
const feed = (entry: unknown, updated = "2026-12-28T10:02:00+08:00") => ({ updated, entry }), read = (...x: unknown[]) => readFeed(feed(x), NOW).items;
const cap = (at: string) => `<alert><info><parameter><valueName>RoadClose_type</valueName><value>預警性封閉</value></parameter><area><circle>${at} 10.0</circle></area></info></alert>`;
describe("讀取示警", () => {
  it("上午、下午的時間", () => { expect(twTime("2026/12/27 下午 05:00:07")).toBe("2026-12-27T17:00:07+08:00"); expect(twTime("2026/12/28 上午 12:05:00")).toBe("2026-12-28T00:05:00+08:00"); expect(twTime("2026/12/28 下午 12:05:00")).toBe("2026-12-28T12:05:00+08:00"); expect(twTime("明天")).toBeNull(); });
  it("拆出道路、地點和原因", () => { expect(read(e("1"))).toMatchObject([{ id: "live-1", title: "台7線 48K+0~50K+0 道路封閉", area: "桃園市 復興區", reason: "邊坡落石，雙向封閉。", start: "2026-12-27T17:00:07+08:00", end: "2026-12-28T18:00:00+08:00", county: "taoyuan" }]); });
  it("同一處只留最新一則；最新的是取消就不顯示", () => { const late = { updated: "2026-12-28T09:00:00+08:00" }; expect(read(e("1"), e("1", { ...late, expires: "2026/12/28 下午 08:00:00" }))).toMatchObject([{ end: "2026-12-28T20:00:00+08:00" }]); expect(read(e("1"), e("1", { ...late, msgType: "Cancel" }))).toEqual([]); });
  it("過期、測試、汽車專用道路、其他示警都不收；其他縣市照收", () => {
    expect(read(e("1", { expires: "2026/12/28 上午 10:00:00" }), e("2", { status: "Test" }), e("4", {}, "桃園市 大園區 台61線 30K+0。受損狀況/管制原因: 事故"), { category: { "@term": "低溫" } })).toEqual([]);
    expect(read(e("3", {}, "花蓮縣 秀林鄉 台14甲線 32K+782~41K+533。受損狀況/管制原因: 結冰"))).toMatchObject([{ county: "hualien" }]);
    expect(read(e("5", {}, "桃園市復興區-宜蘭縣大同鄉 台7線 60K+0~70K+0。受損狀況/管制原因: 坍方"))).toHaveLength(1);
  });
  it("沒有示警時 entry 可能是空的或只有一則", () => { expect(readFeed(feed(undefined), NOW).items).toEqual([]); expect(readFeed(feed(e("1")), NOW).items).toHaveLength(1); });
  it("資料過舊或格式改了要報錯，不能當成沒有封閉", () => { expect(() => readFeed(feed([], "2026-12-27T10:00:00+08:00"), NOW)).toThrow("過舊"); expect(() => readFeed({ error: "x" }, NOW)).toThrow(); expect(() => read(e("1", { effective: "2026-12-27" }))).toThrow(); expect(() => read(e("1", { summary: null }))).toThrow(); });
  it("示警檔的座標是緯度在前", () => { expect(readCap(cap("24.7,121.4"))).toEqual({ kind: "預警性封閉", point: [121.4, 24.7] }); expect(readCap("<x/>")).toEqual({ kind: "", point: null }); });
});
// 2027-01-01 當天的真實示警。updated 是最新一則示警的時間，沒有新示警時不會動
const real = (n: string, updated: string, text: string, end: string, msgType = "Alert") => e(n, { id: `THB-Bobe_635_${n}_43629_20270101171001`, updated, msgType, effective: "2027/1/1 下午 05:00:21", expires: end }, text);
const HEHUAN = [real("24232", "2027-01-01T17:10:01+08:00", "花蓮縣 秀林鄉 台14甲線 32K+782~41K+533。受損狀況/管制原因: 為防範合歡山夜間低溫道路結冰。 ", "2027/1/2 上午 11:00:00", "Update"), real("24231", "2027-01-01T10:42:30+08:00", "南投縣 仁愛鄉 台14甲線 18K+0~32K+781。受損狀況/管制原因: 台14甲線18K翠峰至32.7K松雪樓路段，於今(1)日17時實施道路預警性封閉。 ", "2027/1/2 上午 11:01:00")];
describe("沒有新示警時，封閉中的道路不能消失", () => {
  const at = ms("2027-01-01T19:15:00+08:00"), src = (updated: string, now = at) => liveSource(async (u) => (u.endsWith(".ashx") ? JSON.stringify(feed(HEHUAN, updated)) : "<x/>"), () => now, async () => 0)();
  it("2027-01-01 19:15 要列出兩段台14甲", async () => { const l = await src("2027-01-01T18:08:00+08:00"); expect(l).toMatchObject({ state: "ok", fetchedAt: "2027-01-01T19:15:00+08:00", dataAt: "2027-01-01T18:08:00+08:00" }); expect(l.state === "ok" && l.items.map((i) => i.title).sort()).toEqual(["台14甲線 18K+0~32K+781 道路封閉", "台14甲線 32K+782~41K+533 道路封閉"]); expect(freshLive(l, at)).toBe(l); });
  it("最新示警是 65 分鐘或 350 分鐘前都讀得到", () => { for (const m of [65, 350]) expect(readFeed(feed(HEHUAN, new Date(at - m * 60_000).toISOString()), at).items, String(m)).toHaveLength(2); });
  it("超過 24 小時沒有任何示警才算來源異常", async () => { expect(readFeed(feed(HEHUAN, "2026-12-31T19:20:00+08:00"), at).items).toHaveLength(2); expect(() => readFeed(feed(HEHUAN, "2026-12-31T19:10:00+08:00"), at)).toThrow("過舊"); });
  it("瀏覽器看抓取時間：超過 60 分鐘就顯示無法取得，不看最新示警時間", async () => { const l = await src("2027-01-01T13:25:00+08:00"); expect(freshLive(l, at + 59 * 60_000)).toBe(l); expect(freshLive(l, at + 61 * 60_000)).toEqual({ state: "unavailable" }); });
  it("直接抓的省道不會被當成轉送來的舊資料", async () => { expect(isAging(await src("2027-01-01T18:08:00+08:00"), at + 50 * 60_000)).toBe(false); });
  it("抓取失敗時伺服器紀錄寫出原因，公開回應不寫", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined), fail = (get: () => Promise<string>) => liveSource(get, () => at, async () => 0)(), slow = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    for (const [get, word] of [[async () => { throw slow; }, "逾時"], [async () => "<html>", "格式"], [async () => "{}", "格式"], [async () => JSON.stringify(feed([], "2026-12-25T00:00:00+08:00")), "過舊"], [async () => { throw new Error("503"); }, "503"]] as [() => Promise<string>, string][]) { log.mockClear(); expect(await fail(get)).toEqual({ state: "unavailable" }); expect(log).toHaveBeenCalledTimes(1); expect(String(log.mock.calls[0])).toContain(word); }
    log.mockRestore();
  });
});
describe("伺服器暫存", () => {
  const run = (files: Record<string, string>, entries: unknown[]) => { let now = NOW, down = false; const calls: string[] = []; const src = liveSource(async (u) => { calls.push(u); if (down) throw new Error("x"); if (u.endsWith(".ashx")) return JSON.stringify(feed(entries, new Date(now).toISOString())); const f = files[u.split("/").at(-1)!]; if (!f) throw new Error("404"); return f; }, () => now, async () => 0); return { src, calls, later: (n: number) => { now += n; }, fail: () => { down = true; } }; };
  it("5 分鐘內不管多少人看都只抓一次；示警檔不重抓", async () => { const r = run({ "1.cap": cap("24.72,121.4") }, [e("1")]); const [a] = await Promise.all([r.src(), r.src(), r.src()]); expect(a).toMatchObject({ state: "ok", items: [{ point: [121.4, 24.72], kind: "預警性封閉" }] }); expect(r.calls).toHaveLength(2); r.later(5 * 60_000); await r.src(); expect(r.calls).toHaveLength(3); });
  it("回傳內容不帶內部欄位", async () => { const l = await run({}, [e("1")]).src(); expect(JSON.stringify(l)).not.toMatch(/Capstorage|ours/); expect(l).toMatchObject({ items: [{ point: null }] }); });
  it("沒寫縣市的，用座標判斷", async () => { const t = "台7線 48K+0。受損狀況/管制原因: 坍方"; expect(await run({ "1.cap": cap("24.72,121.4"), "2.cap": cap("24.14,121.28") }, [e("1", {}, t), e("2", {}, t)]).src()).toMatchObject({ items: [{ id: "live-1", county: "taoyuan" }, { id: "live-2", county: "nantou" }] }); });
  it("來源失敗就說無法取得，之後會再試", async () => { const r = run({}, []); expect(await r.src()).toMatchObject({ state: "ok", items: [] }); r.fail(); r.later(5 * 60_000); const n = r.calls.length; expect(await r.src()).toEqual({ state: "unavailable" }); expect(r.calls).toHaveLength(n + 2); await r.src(); expect(r.calls).toHaveLength(n + 2); r.later(60_000); await r.src(); expect(r.calls).toHaveLength(n + 4); });
  it("偶爾回不完整的內容，隔 3 秒重試一次", async () => { let n = 0; const waits: number[] = [], src = liveSource(async () => (n++ ? JSON.stringify(feed([])) : "{}"), () => NOW, async (ms) => { waits.push(ms); }); expect(await src()).toMatchObject({ state: "ok" }); expect(waits).toEqual([3000]); });
  it("示警檔連結不是官方網址就不抓", async () => { const r = run({}, [e("1", { link: { "@href": "http://127.0.0.1/x" } })]); await r.src(); expect(r.calls).toHaveLength(1); });
});
describe("畫面判斷", () => {
  const l: Live = { state: "ok", dataAt: "2026-12-28T10:02:00+08:00", items: [{ id: "a", title: "", area: "", reason: "", kind: "", start: "2026-12-28T17:00:00+08:00", end: "2026-12-29T07:00:00+08:00", updatedAt: "2026-12-28T10:00:00+08:00", point: null, county: null }] };
  it("網頁開太久，舊資料變成無法取得", () => { expect(freshLive(l, NOW)).toBe(l); expect(freshLive(l, NOW + 2 * H)).toEqual({ state: "unavailable" }); });
  it("依今天和時間軸過濾", () => { if (l.state !== "ok") return; const on = (t: number | null) => liveOn(l.items, "2026-12-28", t, NOW).length; expect(on(null)).toBe(1); expect(on(NOW)).toBe(0); expect(on(NOW + 8 * H)).toBe(1); });
});
