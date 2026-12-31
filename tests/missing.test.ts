import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extract } from "../src/lib/extract.ts";
import { eventLinks } from "../src/lib/links.ts";
import { checkEvery, completeness, isDue, missingList, missingOf } from "../src/lib/missing.ts";
import { canRead } from "../src/lib/no-read.ts";
import { pastFor } from "../src/lib/past.ts";
import { ReviewStore } from "../src/lib/review-store.ts";
import type { SportsEvent } from "../src/lib/schema.ts";
import { pagesOf, pageText } from "../scripts/collect/recheck.ts";

const T = "2027-01-01", source = { name: "測試", url: "https://example.com/a", fetchedAt: "2026-12-30T10:00:00+08:00" };
const ev = (o: Partial<SportsEvent> = {}): SportsEvent => ({ id: "2027-03-07-aaaaaa", name: "測試路跑", sport: "running", startDate: "2027-03-07", venue: { name: "公園", city: "臺中市" }, distances: [], registration: {}, status: "scheduled", closureStatus: "not_announced", sources: [source], ...o });
const full = { startTime: "06:00", distances: ["21K"], organizer: "協會", registration: { url: "https://example.com/r" } };

describe("缺資料清單", () => {
  it("列出缺的欄位；地點寫待公布也算缺", () => {
    expect(missingOf(ev())).toEqual(["startTime", "distances", "organizer", "registration"]); expect(missingOf(ev(full))).toEqual([]);
    expect(missingOf(ev({ ...full, venue: { name: "地點待公布", city: "臺中市" } }))).toEqual(["venue"]);
  });
  it("雙北桃園先，再看賽期；結束、取消、齊全的不列", () => {
    const list = missingList([ev({ id: "a", startDate: "2027-01-05" }), ev({ id: "b", startDate: "2027-05-05", venue: { name: "x", city: "新北市" } }), ev({ id: "c", startDate: "2026-12-01" }), ev({ id: "d", status: "cancelled" }), ev({ id: "e", ...full }), ev({ id: "f", startDate: "2027-02-02", venue: { name: "x", city: "桃園市" } })], T);
    expect(list.map((g) => g.event.id)).toEqual(["f", "b", "a"]);
  });
  it("賽前 60 天起每週、14 天起每天", () => {
    expect([61, 60, 15, 14, 0].map((n) => checkEvery(ev({ startDate: new Date(Date.parse(T) + n * 86400_000).toISOString().slice(0, 10) }), T))).toEqual([null, 7, 7, 1, 1]);
    const week = ev({ startDate: "2027-02-10" }), soon = ev({ startDate: "2027-01-08" });
    expect(isDue(week, T, undefined)).toBe(true); expect(isDue(week, T, "2026-12-26T05:00:00+08:00")).toBe(false); expect(isDue(week, T, "2026-12-25T05:00:00+08:00")).toBe(true);
    expect(isDue(soon, T, "2026-12-31T05:00:00+08:00")).toBe(true); expect(isDue(soon, T, "2027-01-01T05:00:00+08:00")).toBe(false); expect(isDue({ ...soon, ...full }, T, undefined)).toBe(false);
  });
  it("完整度：各欄位、封路狀態和縣市都對得起來", () => {
    const c = completeness([ev(), ev({ ...full, closureStatus: "announced" }), ev({ closureStatus: "none" }), ev({ pastClosures: [{ year: 2026, text: "某路", source }] }), ev({ startDate: "2026-12-01" })], T);
    expect(c.total).toBe(4); expect(c.fields.startTime).toBe(1); expect(c.closures).toEqual({ known: 1, none: 1, past: 1, unknown: 1 }); expect(c.counties.find((x) => x.name === "臺中市")).toEqual({ name: "臺中市", total: 4, known: 1, unknown: 2 }); expect(c.overdue).toEqual([]);
  });
});

describe("從簡章文字抽資料", () => {
  it("分得出起跑、報到和管制的時間", () => {
    const x = extract("活動日期：2027年3月7日（日）\n04:30 開始報到\n全馬上午5時30分起跑，半馬 6:00 鳴槍。\n上午4時至10時30分管制中山路（民權路至民生路）全線車道。\n下午2點半頒獎");
    expect(x.start).toBe("05:30"); expect(x.years).toEqual([2027]); expect(x.times.filter((t) => t.label === "報到").map((t) => t.time)).toEqual(["04:30"]); expect(x.times.filter((t) => t.label === "管制").map((t) => t.time)).toContain("10:30"); expect(x.times.map((t) => t.time)).toContain("14:30");
    expect(x.roads).toEqual(["中山路(民權路至民生路)"]);
  });
  it("距離去掉重複、由長到短；民國年換成西元", () => { const x = extract("組別：４２.195公里、21K、10KM、21 公里。116年3月7日"); expect(x.distances).toEqual(["42.195K", "21K", "10K"]); expect(x.years).toEqual([2027]); });
  it("沒有資料時不猜", () => { expect(extract("歡迎參加")).toEqual({ times: [], distances: [], roads: [], urls: [], years: [], start: null }); expect(extract("全程 25:99 起跑").start).toBeNull(); });
  it("很長的內容也很快", () => { const t = Date.now(); extract("中山路（".repeat(50_000)); extract("12".repeat(100_000)); expect(Date.now() - t).toBeLessThan(3000); });
});

describe("不能抓的網站", () => {
  it("連結照常顯示，但程式不去讀", () => {
    for (const u of ["https://bao-ming.com/eb/content/1", "https://irunner.biji.co/2027KHM", "https://running.biji.co/x", "https://eventgo.tw/event/1", "https://overpass-api.de/api"]) {
      expect(canRead(u), u).toBe(false); expect(eventLinks(ev({ registration: { url: u } }), Date.parse("2027-01-01T00:00:00+08:00"), T).links[0]?.url).toBe(u);
    }
    expect(canRead("https://www.sportsnet.org.tw/a")).toBe(true); expect(canRead("ftp://example.com/")).toBe(false);
  });
  it("重查只讀活動自己的頁面，不讀共用的列表頁", () => {
    const a = ev({ id: "a", officialUrl: "https://a.tw/race/1", sources: [{ ...source, url: "https://list.tw/all" }] }), b = ev({ id: "b", sources: [{ ...source, url: "https://list.tw/all" }] });
    expect(pagesOf(a, [a, b])).toEqual(["https://a.tw/race/1"]); expect(pagesOf(b, [a, b])).toEqual([]);
    expect(pageText("<script>6:00 起跑</script><p>07:00&nbsp;起跑</p>").trim()).toBe("07:00 起跑");
  });
});

describe("往年參考", () => {
  const p = ev({ startDate: "2027-09-12", venue: { name: "凱道", city: "臺北市" }, pastClosures: [{ year: 2026, text: "某路", source }] });
  it("只列當天、路線經過的縣市，而且今年還沒公告的", () => {
    expect(pastFor([p], "2027-09-12", "2027-09-12", ["taipei"])).toHaveLength(1); expect(pastFor([p], "2027-09-13", "2027-09-13", ["taipei"])).toEqual([]); expect(pastFor([p], "2027-09-12", "2027-09-12", ["taoyuan"])).toEqual([]);
    expect(pastFor([{ ...p, closureStatus: "announced" }], "2027-09-12", "2027-09-12", ["taipei"])).toEqual([]); expect(pastFor([{ ...p, status: "cancelled" }], "2027-09-12", "2027-09-12", ["taipei"])).toEqual([]);
  });
});

describe("審核頁補資料", () => {
  const make = (e: SportsEvent) => { const root = fs.mkdtempSync(path.join(os.tmpdir(), "fill-")), f = path.join(root, "events/2027", `${e.id}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(e)); return { store: new ReviewStore(root, () => Date.parse("2027-01-01T10:00:00+08:00")), read: () => JSON.parse(fs.readFileSync(f, "utf8")) as SportsEvent }; };
  it("只補空白欄位並記下來源", () => {
    const { store, read } = make(ev()); store.fillEvent(ev().id, { startTime: "06:30", registrationUrl: "https://bao-ming.com/eb/content/9" }, "https://organizer.tw/rules");
    expect(read()).toMatchObject({ startTime: "06:30", registration: { url: "https://bao-ming.com/eb/content/9" }, sources: [{ url: source.url }, { name: "organizer.tw", url: "https://organizer.tw/rules", fetchedAt: "2027-01-01T10:00:00+08:00" }] });
    expect(() => store.fillEvent(ev().id, { startTime: "07:00" }, "https://organizer.tw/rules")).toThrow("已經有資料"); expect(read().startTime).toBe("06:30");
  });
  it("貼上的原文混進來會被擋下，檔案不變", () => {
    const { store, read } = make(ev()); expect(() => store.fillEvent(ev().id, { startTime: "06:30", raw: "簡章全文" } as never, "https://organizer.tw/")).toThrow(); expect(() => store.fillEvent(ev().id, {}, "https://organizer.tw/")).toThrow("沒有要補的資料"); expect(() => store.fillEvent(ev().id, { startTime: "06:30" }, "不是網址")).toThrow("來源網址"); expect(read()).toEqual(ev());
  });
});
