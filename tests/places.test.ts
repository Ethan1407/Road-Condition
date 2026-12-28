import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { indexPlaces, placeKey, searchPlaces, type PlaceFile } from "../src/lib/places.ts";

const small: PlaceFile = { kinds: ["district", "station", "road", "sight"], districts: ["板橋區", "大安區", "大園區"], places: [["板橋", 1, 121.46, 25.01, 0], ["板橋區", 0, 121.45, 25.0, 0], ["文化路一段", 2, 121.46, 25.01, 0], ["文化路", 2, 121.2, 25.05, 2], ["台北101", 3, 121.56, 25.03, 1], ["中正路", 2, 121.2, 25.05, 2], ["中正路", 2, 121.46, 25.0, 0]] };
const ix = indexPlaces(small), names = (q: string, near?: [number, number]) => searchPlaces(ix, q, near).map((p) => p.name);
describe("地名搜尋", () => {
  it("台和臺、全形和空白都當成一樣", () => { expect(placeKey("台 北１０１")).toBe("臺北101"); expect(names("臺北101")).toEqual(["台北101"]); });
  it("加了車站、行政區也找得到", () => { expect(names("捷運板橋站")[0]).toBe("板橋"); expect(names("板橋區文化路")).toEqual(["文化路一段"]); expect(names("板橋 文化路")).toEqual(["文化路一段"]); });
  it("同名的路，離畫面近的在前面", () => { expect(searchPlaces(ix, "中正路", [121.46, 25.0])[0]!.district).toBe("板橋區"); expect(searchPlaces(ix, "中正路", [121.2, 25.05])[0]!.district).toBe("大園區"); });
  it("空白或找不到時沒有結果", () => { expect(names("  ")).toEqual([]); expect(names("沒有這裡")).toEqual([]); });
  it("正式索引找得到常用地名，54 區都在", () => {
    const file = JSON.parse(fs.readFileSync("public/places.json", "utf8")) as PlaceFile, all = indexPlaces(file); expect(file.places.filter((p) => file.kinds[p[1]] === "district")).toHaveLength(54);
    for (const q of ["臺北車站", "西門町", "桃園機場", "淡水老街", "石門水庫", "士林夜市", "故宮", "大佳河濱公園", "中山北路", "仰德大道", "新北市政府", "烏來"]) expect(searchPlaces(all, q, [121.5, 25.0]).length, q).toBeGreaterThan(0);
  });
});
