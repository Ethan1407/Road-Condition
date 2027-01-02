import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { isStale, linkTargets, looksGone, mergeLinks, staleClosures, stateOf } from "../src/lib/link-check.ts";
import { activeBetween, activeOn, arrangeSpan, unknownNote, verdict } from "../src/lib/closures.ts";
import { closureSchema, type Closure, type SportsEvent } from "../src/lib/schema.ts";

const now = Date.parse("2027-04-10T12:00:00+08:00"), src = (url: string) => [{ name: "公告", url, fetchedAt: "2027-01-01T00:00:00+08:00" }];
const c = (x: Partial<Closure>) => ({ id: "c-1", title: "山路夜間封閉", status: "confirmed", verification: "verified", verifiedAt: "2027-01-01T08:00:00+08:00", windows: [], daily: { from: "2027-01-01", until: null, closed: [] }, segments: [], sources: src("https://a.test/1"), ...x }) as unknown as Closure;
const e = (x: Partial<SportsEvent>) => ({ id: "e-1", name: "路跑", startDate: "2027-05-01", status: "scheduled", registration: {}, sources: src("https://a.test/1"), ...x }) as unknown as SportsEvent;

describe("太久沒有重新確認", () => {
  it("沒有結束日、超過 90 天才算", () => { expect(isStale(c({}), now)).toBe(true); expect(isStale(c({ verifiedAt: "2027-01-11T08:00:00+08:00" }), now)).toBe(false); });
  it("有結束日、已取消、即時資料都不算", () => { expect(staleClosures([c({ daily: { from: "2027-01-01", until: "2027-12-31", closed: [] } }), c({ status: "cancelled" }), c({ verification: "live" })], now)).toEqual([]); });
});
describe("每週連結檢查", () => {
  it("只查還沒結束的，同一個網址只查一次並記下用在哪裡", () => {
    const t = linkTargets([c({}), c({ id: "c-old", daily: { from: "2026-01-01", until: "2026-02-01", closed: [] }, sources: src("https://a.test/old") })], [e({ officialUrl: "https://a.test/2" }), e({ id: "e-old", startDate: "2027-04-09", sources: src("https://a.test/old") }), e({ id: "e-x", status: "cancelled", sources: src("https://a.test/old") })], now);
    expect(t.map((x) => x.url)).toEqual(["https://a.test/1", "https://a.test/2"]); expect(t[0]!.items.map((i) => i.id)).toEqual(["c-1", "e-1"]);
  });
  it("404 算失效；連不上、拒絕、伺服器錯誤只算這次讀不到", () => { expect(["網站回應 404", "網站回應 410", "網頁寫找不到", "連線失敗：timeout", "網站拒絕（403）", "網站回應 503"].map(stateOf)).toEqual(["gone", "gone", "gone", "later", "later", "later"]); });
  it("回 200 但標題寫找不到", () => { expect(looksGone("<title>404 - 找不到頁面</title>")).toBe(true); expect(looksGone("<title>第 404 期路跑</title>")).toBe(false); expect(looksGone("<title>中山路封閉公告</title><p>找不到</p>")).toBe(false); });
  it("持續失效時保留第一次發現的日期，恢復就移除", () => {
    const t = { url: "https://a.test/1", items: [] }, a = mergeLinks(null, "2027-04-01T00:00:00+08:00", 1, [{ target: t, reason: "網站回應 404" }]), b = mergeLinks(a, "2027-04-08T00:00:00+08:00", 1, [{ target: t, reason: "網站回應 404" }]);
    expect(b.links[0]!.since).toBe("2027-04-01T00:00:00+08:00"); expect(mergeLinks(b, "2027-04-15T00:00:00+08:00", 1, []).links).toEqual([]);
  });
});

describe("看路況才封的管制（合歡山雪季）", () => {
  const snow = closureSchema.parse(JSON.parse(fs.readFileSync("data/closures/2027/2027-01-01-route-14a-snow.json", "utf8"))), on = (day: string) => activeOn([snow], day, null, []);
  it("雪季每天晚上都列出，寫「看路況」，不說成每天封閉，也不說公告沒寫", () => { const [a] = on("2027-01-17"); expect(verdict(a!)).toMatchObject({ kind: "unknown", text: "看路況" }); expect(unknownNote(snow)).toContain("不是每天都封"); expect(on("2027-03-02")).toEqual([]); });
  it("看半年時不會收進長期施工", () => { const s = arrangeSpan(activeBetween([snow], Date.parse("2027-01-02T10:00:00+08:00"), "2027-07-01"), Date.parse("2027-01-02T10:00:00+08:00")); expect(s.long).toEqual([]); expect(s.soon).toHaveLength(1); });
  it("線從翠峰經過武嶺到大禹嶺", () => { const g = snow.segments[0]!.geometry as { coordinates: [number, number][] }; for (const p of [[121.2747, 24.1372], [121.3079, 24.1793]]) expect(Math.min(...g.coordinates.map(([x, y]) => Math.hypot(x - p[0]!, y - p[1]!)))).toBeLessThan(0.004); });
});
