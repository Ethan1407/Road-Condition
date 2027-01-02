import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { checkRoute, prepare } from "../src/lib/check.ts";
import { activeBetween, activeOn, arrange } from "../src/lib/closures.ts";
import { closureWhen } from "../src/lib/closure-text.ts";
import { byCounty } from "../src/lib/county-tags.ts";
import { meters, type LngLat } from "../src/lib/gpx.ts";
import { asClosures, mergeLive, NOT_SURE_M, notSure } from "../src/lib/live-closure.ts";
import { locate } from "../src/lib/live-road.ts";
import { liveSource } from "../src/lib/live.ts";
import type { LiveItem } from "../src/lib/live-types.ts";
import { lines, signs } from "../src/lib/map-marks.ts";
import { rideOf } from "../src/lib/ride.ts";
import { kmLine, kmRange, roadRef, wholeRoad, type KmFile } from "../src/lib/road-km.ts";
import { ms } from "../src/lib/time.ts";
import { closure } from "./helpers.ts";

const KM = JSON.parse(fs.readFileSync("src/lib/road-km.json", "utf8")) as KmFile;
/** 2027-01-01 的真實示警：只有翠峰一個代表點 */
const POINT: LngLat = [121.1987, 24.1064];
const raw = (o: Partial<LiveItem> = {}): LiveItem => ({ id: "live-1", title: "台14甲線 18K+0~32K+781 道路封閉", area: "南投縣 仁愛鄉", reason: "為防範合歡山夜間低溫道路結冰。", kind: "預警性封閉", start: "2027-01-01T17:00:00+08:00", end: "2027-01-02T10:00:00+08:00", updatedAt: "2027-01-01T17:00:00+08:00", point: POINT, county: "nantou", ...o });
const item = (o: Partial<LiveItem> = {}) => { const i = raw(o); return { ...i, ...locate(KM, i) }; };
const part = (a: number, b: number) => kmLine(KM, "14甲", { from: a * 1000, to: b * 1000 })!;
const go = (l: LngLat[], start: string, i = item(), speedKmh = 20) => checkRoute(prepare([l]), asClosures([i]), { start: ms(start), speedKmh });

describe("省道里程換成路段", () => {
  it("編號和里程的寫法", () => {
    expect(roadRef("台14甲線 18K+0")).toBe("14甲"); expect(roadRef("臺 7 線")).toBe("7"); expect(roadRef("縣道193線")).toBeNull();
    expect(kmRange("台14甲線 18K+0~32K+781")).toEqual({ from: 18000, to: 32781 }); expect(kmRange("50K+0~48K+500")).toEqual({ from: 48500, to: 50000 }); expect(kmRange("18K")).toEqual({ from: 18000, to: 18000 }); expect(kmRange("全線")).toBeNull();
  });
  it("台14甲 18K 到 32.8K：起點是翠峰，長度和里程相符", () => {
    const l = part(18, 32.781), long = l.slice(1).reduce((n, p, i) => n + meters(l[i]!, p), 0); expect(meters(l[0]!, POINT)).toBeLessThan(150); expect(Math.abs(long - 14781)).toBeLessThan(900);
  });
  it("車友常騎的省道都有線形", () => { for (const r of ["14甲", "14", "8", "7", "7甲", "7乙", "9甲", "18", "20", "21", "24", "2", "2甲", "11"]) expect(wholeRoad(KM, r).length, r).toBeGreaterThan(0); });
  it("線形中間缺一截、里程超出、代表點離太遠，都算換算失敗，不畫錯的路段", () => {
    expect(kmLine(KM, "8", { from: 30000, to: 70000 })).toBeNull(); expect(kmLine(KM, "14甲", { from: 60000, to: 61000 })).toBeNull(); expect(kmLine(KM, "99", { from: 0, to: 1 })).toBeNull(); expect(kmLine(KM, "14甲", { from: 18000, to: 32781 }, [121.5, 25])).toBeNull();
  });
  it("只寫一個公里數時畫出前後一小段", () => { const l = kmLine(KM, "14甲", { from: 20000, to: 20000 })!; expect(l.slice(1).reduce((n, p, i) => n + meters(l[i]!, p), 0)).toBeGreaterThan(200); });
  it("伺服器附上路段和經過的縣市；換算不出時附上整條路", async () => {
    const got = item(); expect(got.lines).toHaveLength(1); expect(got.road).toBeUndefined(); expect(got.counties).toContain("nantou");
    const bad = item({ title: "台14甲線 道路封閉" }); expect(bad.lines).toBeUndefined(); expect(bad.road!.flat().length).toBeGreaterThan(20); expect(item({ title: "某某路 道路封閉" }).road).toBeUndefined();
    const feed = { updated: "2027-01-01T20:00:00+08:00", entry: [{ id: "THB-Bobe_634_9_43613_20270101170000", updated: "2027-01-01T17:00:00+08:00", link: { "@href": "x" }, summary: { "#text": "南投縣 仁愛鄉 台14甲線 18K+0~32K+781。受損狀況/管制原因: 結冰" }, category: { "@term": "道路封閉" }, status: "Actual", msgType: "Alert", effective: "2027/01/01 下午 05:00:00", expires: "2027/01/02 上午 10:00:00" }] };
    const l = await liveSource(async () => JSON.stringify(feed), () => ms("2027-01-01T20:01:00+08:00"), async () => {}, (i) => locate(KM, i))(); expect(l).toMatchObject({ state: "ok", items: [{ lines: [expect.any(Array)] }] });
  });
});

describe("路線檢查：省道即時封閉", () => {
  const NIGHT = "2027-01-01T20:00:00+08:00";
  it("從兩端進入、只騎中間，都是會遇到", () => {
    for (const l of [part(10, 25), [...part(25, 41)].reverse(), part(22, 27), [...part(22, 27)].reverse()]) { const r = go(l, NIGHT); expect(r.length).toBeGreaterThan(0); expect(r[0]).toMatchObject({ result: "hit", kind: "along", reasons: [] }); }
  });
  it("平行但沒有經過、只騎沒有封的那一段，不會列入", () => {
    expect(go(part(22, 27).map(([x, y]): LngLat => [x + 0.02, y + 0.02]), NIGHT).filter((e) => e.kind === "along")).toEqual([]); expect(go(part(2, 16), NIGHT)).toEqual([]);
  });
  it("封閉前、封閉中、跨夜、開放後", () => {
    const l = part(22, 27); expect(go(l, "2027-01-01T12:00:00+08:00")[0]).toMatchObject({ result: "clear" }); expect(go(l, "2027-01-01T17:30:00+08:00")[0]!.result).toBe("hit"); expect(go(l, "2027-01-02T03:00:00+08:00")[0]!.result).toBe("hit"); expect(go(l, "2027-01-02T09:55:00+08:00")[0]!.result).toBe("hit"); expect(go(l, "2027-01-02T12:00:00+08:00")[0]!.result).toBe("clear");
  });
  it("寫明之後看路況決定的，預定時間過了也要請使用者確認", () => {
    const i = item({ reason: "預警性封閉至2日10時，之後視路況決定是否開放。" }); expect(i.reopen).toBe(true); expect(item().reopen).toBeUndefined();
    const r = go(part(22, 27), "2027-01-02T12:00:00+08:00", i)[0]!; expect(r.result).toBe("confirm"); expect(r.reasons.join()).toContain("看路況"); expect(go(part(22, 27), "2027-01-04T12:00:00+08:00", i)).toEqual([]);
    const a = activeOn(asClosures([i]), "2027-01-02")[0]!; expect(closureWhen(a, "2027-01-02")).toContain("看路況決定");
  });
  it("換算失敗：同一條路或代表點 5 公里內都要提醒，遠的不提醒", () => {
    const bad = item({ title: "台14甲線 道路封閉" }); expect(go(part(22, 27), NIGHT, bad)).toEqual([]);
    expect(notSure([part(34, 40)], [bad]).map((x) => x.id)).toEqual(["live-1"]); // 離代表點很遠，但在同一條路
    const north: LngLat[] = [[POINT[0], POINT[1] + 0.04], [POINT[0] + 0.01, POINT[1] + 0.04]], none = { ...bad, road: undefined }; expect(NOT_SURE_M).toBe(5000); expect(notSure([north], [none])).toHaveLength(1); expect(notSure([north.map(([x, y]): LngLat => [x, y + 0.03])], [none])).toEqual([]);
    expect(notSure([part(22, 27)], [item()])).toEqual([]); // 換算成功的由路段判斷
    // 既沒有路段也沒有座標，只知道縣市：不能安靜地略過
    expect(notSure([north], [{ ...none, point: null }])).toHaveLength(1);
  });
});

describe("即時封閉放進主要清單", () => {
  const now = ms("2027-01-01T20:00:00+08:00"), live = () => asClosures([item()]);
  it("標成公告沒寫、排在不能騎的那一級，不會收合", () => {
    const open = closure({ id: "a", windows: [{ start: "2027-01-01T06:00:00+08:00", end: "2027-01-01T23:00:00+08:00" }] }), closed = { ...open, id: "b", bicycleAccess: "closed" as const };
    for (const l of [activeBetween([...live(), open, closed], now, "2027-07-01"), activeOn([...live(), open, closed], "2027-01-01")]) { const { main, long } = arrange(l, now); expect(long).toEqual([]); expect(main.map((i) => i.closure.id).slice(0, 2).sort()).toEqual(["b", "live-1"]); expect(main[2]!.closure.id).toBe("a"); expect(rideOf(main.find((i) => i.closure.id === "live-1")!)).toBe("unknown"); }
  });
  it("縣市標籤和地圖都算進去；沒有座標的不畫在錯的地方", () => {
    const a = activeOn(live(), "2027-01-01"); expect(byCounty(a).get("nantou")).toHaveLength(1); expect(lines(a)[0]!.properties).toMatchObject({ live: true, ride: "unknown", dash: false }); expect(signs(a).length).toBeGreaterThan(0);
    const spot = activeOn(asClosures([item({ title: "某某路 道路封閉" })]), "2027-01-01"); expect(lines(spot)).toEqual([]); expect(signs(spot)[0]!.geometry).toEqual({ type: "Point", coordinates: POINT });
    const none = activeOn(asClosures([item({ title: "某某路 道路封閉", point: null })]), "2027-01-01"); expect(none).toHaveLength(1); expect(lines(none)).toEqual([]); expect(signs(none)).toEqual([]); expect(byCounty(none).get("nantou")).toHaveLength(1);
  });
  it("和已審核的封路重複時只列一筆，留較完整的", () => {
    const seg = (a: number, b: number) => ({ name: `台14甲線 ${a}K–${b}K`, geometry: { type: "LineString" as const, coordinates: part(a, b) }, extent: "exact" as const, level: "ground" as const, direction: "both" as const }), day = [{ start: "2027-01-01T17:00:00+08:00", end: "2027-01-02T10:00:00+08:00" }];
    const ids = (c: Parameters<typeof mergeLive>[0]) => mergeLive(c, [item()], now).map((x) => x.id);
    expect(ids([closure({ id: "same", windows: day, segments: [seg(17, 33)], bicycleAccess: "closed" })])).toEqual(["same"]); // 已審核的涵蓋整段，又寫了自行車
    expect(ids([closure({ id: "small", windows: day, segments: [seg(20, 22)] })])).toEqual(["live-1"]); // 已審核的只有一小段，又沒有寫自行車
    expect(ids([closure({ id: "small", windows: day, segments: [seg(20, 22)], bicycleAccess: "closed" })]).sort()).toEqual(["live-1", "small"]); // 寫了不能騎的不能藏起來
    expect(ids([closure({ id: "snow", segments: [seg(17, 33)], windows: day, conditional: "路面結冰或積雪時" })]).sort()).toEqual(["live-1", "snow"]); // 看路況才封的，不能蓋掉真的在封的
    expect(ids([closure({ id: "other", windows: day })]).sort()).toEqual(["live-1", "other"]);
    expect(ids([closure({ id: "later", segments: [seg(17, 33)], windows: [{ start: "2027-02-01T17:00:00+08:00", end: "2027-02-02T10:00:00+08:00" }] })]).sort()).toEqual(["later", "live-1"]);
  });
});
