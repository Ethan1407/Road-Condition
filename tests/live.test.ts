import { describe, expect, it } from "vitest";
import { liveSource, readCap, readFeed, twTime } from "../src/lib/live.ts";
import { freshLive, liveOn, type Live } from "../src/lib/live-types.ts";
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
  it("資料過舊或格式改了要報錯，不能當成沒有封閉", () => { expect(() => readFeed(feed([], "2026-12-28T09:00:00+08:00"), NOW)).toThrow("過舊"); expect(() => readFeed({ error: "x" }, NOW)).toThrow(); expect(() => read(e("1", { effective: "2026-12-27" }))).toThrow(); expect(() => read(e("1", { summary: null }))).toThrow(); });
  it("示警檔的座標是緯度在前", () => { expect(readCap(cap("24.7,121.4"))).toEqual({ kind: "預警性封閉", point: [121.4, 24.7] }); expect(readCap("<x/>")).toEqual({ kind: "", point: null }); });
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
