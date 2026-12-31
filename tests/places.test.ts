import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { indexPlaces, placeKey, searchPlaces, type PlaceFile } from "../src/lib/places.ts";

const small: PlaceFile = { kinds: ["district", "station", "road", "sight"], districts: ["新北市板橋區", "臺北市大安區", "桃園市大園區"], places: [["板橋", 1, 121.46, 25.01, 0], ["板橋區", 0, 121.45, 25.0, 0], ["文化路一段", 2, 121.46, 25.01, 0], ["文化路", 2, 121.2, 25.05, 2], ["台北101", 3, 121.56, 25.03, 1], ["中正路", 2, 121.2, 25.05, 2], ["中正路", 2, 121.46, 25.0, 0]] };
const ix = indexPlaces(small), names = (q: string, near?: [number, number]) => searchPlaces(ix, q, near).map((p) => p.name);
describe("地名搜尋", () => {
  it("台和臺、全形和空白都當成一樣", () => { expect(placeKey("台 北１０１")).toBe("臺北101"); expect(names("臺北101")).toEqual(["台北101"]); });
  it("加了車站、行政區也找得到", () => { expect(names("捷運板橋站")[0]).toBe("板橋"); expect(names("板橋區文化路")).toEqual(["文化路一段"]); expect(names("板橋 文化路")).toEqual(["文化路一段"]); expect(names("新北市板橋區文化路")).toEqual(["文化路一段"]); });
  it("重複載入的地名只列一次", () => { expect(searchPlaces([...ix, ...indexPlaces(small)], "台北101").map((p) => p.name)).toEqual(["台北101"]); });
  it("同名的路，離畫面近的在前面", () => { expect(searchPlaces(ix, "中正路", [121.46, 25.0])[0]!.district).toBe("新北市板橋區"); expect(searchPlaces(ix, "中正路", [121.2, 25.05])[0]!.district).toBe("桃園市大園區"); });
  it("空白或找不到時沒有結果", () => { expect(names("  ")).toEqual([]); expect(names("沒有這裡")).toEqual([]); });
  const read = (n: string) => JSON.parse(fs.readFileSync(`public/places/${n}.json`, "utf8")) as PlaceFile, top = read("top"), towns = (f: PlaceFile) => f.places.filter((p) => f.kinds[p[1]] === "district").length;
  it("368 個鄉鎮市區都在，分區加起來也一樣", () => { expect(towns(top)).toBe(368); expect(["north", "central", "south", "east", "islands"].map((r) => towns(read(r))).reduce((a, b) => a + b, 0)).toBe(368); });
  it("正式索引找得到各地常用地名", () => {
    const all = indexPlaces(top).concat(...["north", "central", "south", "east", "islands"].map((r) => indexPlaces(read(r))));
    for (const q of ["臺北車站", "西門町", "桃園機場", "淡水老街", "石門水庫", "士林夜市", "故宮", "大佳河濱公園", "中山北路", "仰德大道", "新北市政府", "烏來", "武嶺", "埔里", "太魯閣", "日月潭", "臺中車站", "南投縣仁愛鄉", "羅東", "左營", "墾丁", "阿里山", "馬公", "金城"]) expect(searchPlaces(all, q, [121.5, 25.0]).length, q).toBeGreaterThan(0);
    expect(searchPlaces(all, "南投縣仁愛鄉")[0]).toMatchObject({ name: "仁愛鄉", kind: "district" });
  });
});
