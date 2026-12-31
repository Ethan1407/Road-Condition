import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { activeOn, nextDay, recursOn, ruleText } from "../src/lib/closures.ts";
import type { CountyCode } from "../src/lib/counties.ts";
import { countiesOf, countyAt } from "../src/lib/county-at.ts";
import { canRead } from "../src/lib/no-read.ts";
import type { Daily, SportsEvent } from "../src/lib/schema.ts";
import { windowText } from "../src/lib/time.ts";
import { closure } from "./helpers.ts";

describe("座標在哪個縣市", () => {
  // 各縣市政府或市區的一個點
  const points: Record<CountyCode, [number, number]> = {
    taipei: [121.5645, 25.0375], new_taipei: [121.4657, 25.0123], keelung: [121.7419, 25.1315], taoyuan: [121.301, 24.993], hsinchu_city: [120.9686, 24.8067], hsinchu: [121.0129, 24.8269],
    miaoli: [120.8208, 24.5649], taichung: [120.6469, 24.1618], changhua: [120.5444, 24.0755], nantou: [120.6903, 23.9026], yunlin: [120.5267, 23.6991], chiayi_city: [120.4525, 23.4812], chiayi: [120.2930, 23.4587],
    tainan: [120.1851, 22.9921], kaohsiung: [120.312, 22.6208], pingtung: [120.4879, 22.6829], yilan: [121.7631, 24.7306], hualien: [121.6197, 23.9912], taitung: [121.1507, 22.7554],
    penghu: [119.5664, 23.57], kinmen: [118.3171, 24.4368], lienchiang: [119.9517, 26.1575],
  };
  it.each(Object.entries(points))("%s", (code, p) => { expect(countyAt(p)).toBe(code); });
  it("離島屬於本島的縣市", () => {
    expect(countyAt([121.4897, 22.6613])).toBe("taitung"); expect(countyAt([121.55, 22.045])).toBe("taitung"); expect(countyAt([120.371, 22.341])).toBe("pingtung"); // 綠島、蘭嶼、小琉球
  });
  it("交界兩側分得出來，跨過去時兩個縣市都有", () => {
    expect(countyAt([121.5095, 25.0445])).toBe("taipei"); expect(countyAt([121.486, 25.0445])).toBe("new_taipei"); // 淡水河兩岸
    expect(countiesOf([[121.5095, 25.0445], [121.486, 25.0445]])).toEqual(["taipei", "new_taipei"]);
  });
  it("海上不屬於任何縣市，岸邊不遠的點在容許距離內才算", () => {
    for (const p of [[119.9, 24.3], [122.5, 24.5], [120, 21.5]] as [number, number][]) { expect(countyAt(p)).toBeNull(); expect(countyAt(p, 300)).toBeNull(); }
  });
});

describe("重複的管制", () => {
  const base: Daily = { from: "2026-12-28", until: "2027-01-31", closed: [{ start: "09:00", end: "17:00" }] };
  const on = (d: Daily, day: string) => activeOn([closure({ windows: [], daily: d })], day);
  it("每週固定日：只有那幾天有，跨年照算", () => {
    const d: Daily = { ...base, weekdays: [2, 3, 4] }; expect(ruleText(d)).toBe("每週二到四"); // 2026-12-29 是週二
    expect(["2026-12-28", "2026-12-29", "2026-12-31", "2027-01-01", "2027-01-05"].map((x) => on(d, x).length)).toEqual([0, 1, 1, 0, 1]);
    expect(windowText(on(d, "2027-01-05")[0]!.segments[0]!.windows[0]!, "2027-01-05")).toBe("09:00–17:00"); expect(nextDay(d, "2027-01-01", "2027-02-28")).toBe("2027-01-05");
  });
  it("例外日期不管制，指定假日照樣管制", () => {
    const d: Daily = { ...base, weekdays: [0, 6], extra: ["2027-01-01"], except: ["2027-01-02"] };
    expect(ruleText(d)).toBe("每週六、日和指定假日"); expect(["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"].map((x) => recursOn(d, x))).toEqual([false, true, false, true]);
    expect(on(d, "2027-01-02")).toHaveLength(0); expect(on(d, "2027-02-06")).toHaveLength(0); // 過了結束日
  });
  it("整天的每日管制", () => {
    const all = on({ ...base, closed: [{ start: "00:00", end: "24:00" }] }, "2027-01-01")[0]!.segments[0]!.windows; expect(windowText(all[0]!, "2027-01-01")).toBe("整天");
  });
});

describe("活動連結", () => {
  const all = fs.readdirSync("data/events", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join("data/events", f), "utf8")) as SportsEvent);
  it("連結數量不能比升級前少，不能讀的網站也照樣保留", () => {
    // 升級前（f1c5a93）的數量
    expect(all.length).toBeGreaterThanOrEqual(280); expect(all.filter((e) => e.registration.url).length).toBeGreaterThanOrEqual(116); expect(all.filter((e) => e.officialUrl).length).toBeGreaterThanOrEqual(129);
    expect(all.filter((e) => e.registration.url || e.officialUrl).length).toBeGreaterThanOrEqual(224);
    expect(all.some((e) => [e.registration.url, e.officialUrl].some((u) => u && !canRead(u)))).toBe(true); // 只給使用者點，程式不讀
  });
});
