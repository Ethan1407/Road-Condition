import { describe, expect, it } from "vitest";
import { isOver, readRadio } from "../src/lib/live-radio.ts";
import { radioSource } from "../src/lib/radio-feed.ts";
import { ms } from "../src/lib/time.ts";

// 欄位和寫法取自 2026-12-28 的真實資料，內容是練習用
const NOW = ms("2026-12-28T10:48:00+08:00");
const r = (comment: string, o: Record<string, string> = {}) => ({ UID: "11512280001-0", srcdetail: "公路局北區養護工程分局", roadtype: "交通障礙", areaNm: "(北橫公路)-台７線", road: "", comment, happendate: "2026-12-28", happentime: "09:15:00.0000000", modDttm: "2026-12-28 10:19:34.143", x1: "121.40469", y1: "24.67498", direction: "雙向", region: "N", ...o });
const read = (...rows: object[]) => readRadio({ result: rows }, NOW).items, one = (c: string, o?: Record<string, string>) => read(r(c, o));
describe("警廣坍方與道路中斷", () => {
  it("有公里數的才用座標", () => {
    expect(one("雙向在49.8公里.邊坡坍方.道路不通")).toEqual([{ id: "pbs-11512280001", title: "台7線 坍方或土石", area: "公路局北區養護工程分局", reason: "雙向在49.8公里.邊坡坍方.道路不通", kind: "道路不通", start: "2026-12-28T09:15:00+08:00", end: null, updatedAt: "2026-12-28T10:19:34+08:00", point: [121.40469, 24.67498], county: "taoyuan" }]);
    expect(one("新烏路落石.請小心", { srcdetail: "新店分局", areaNm: "", x1: "121.5598", y1: "25.09108" })).toMatchObject([{ kind: "沒有寫明是否封閉", point: null }]);
  });
  it("路樹、淹水要寫明不通才收", () => { expect(one("在31公里.路樹倒塌")).toEqual([]); expect(one("在49公里.路樹倒塌.無法通行")).toHaveLength(1); expect(one("在49公里.地下道淹水.封閉")).toMatchObject([{ title: "台7線 淹水" }]); expect(one("在49公里.內.木板")).toEqual([]); });
  it("「目前封路」不是路名", () => { expect(one(".中專一線 往大雪山方向 林木倒塌 撞到高壓電線桿 目前封路 無法通行", { srcdetail: "烏來分駐所", areaNm: "新北市-烏來區" })).toMatchObject([{ title: "新北市-烏來區 路樹或物體倒塌", kind: "道路不通" }]); });
  it("同一件事只看最新的，已排除就不顯示", () => { const a = r("在49公里.落石"); expect(read(a, { ...a, UID: "11512280001-10", comment: "在49公里*18:57北分局：已排除*.落石" }, { ...a, UID: "11512280001-9" })).toEqual([]); });
  it("分得出已排除和預計排除", () => {
    for (const s of ["北上*0915北控:排除*.三重", "在31.9公里*18:57北分局：已排除*.坪林", "西行(已排除)落石", "*0135國七隊 排除*.落石", "於今日7時解除管制恢復通行"]) expect(isOver(s), s).toBe(true);
    for (const s of ["坍方.預計18時恢復通行", "落石尚未排除", "搶修中，預定明日搶通", "俟邊坡穩定後恢復通行", "落石待排除"]) expect(isOver(s), s).toBe(false);
  });
  it("提醒、施工、只有民眾回報、汽車專用道路都不收", () => {
    expect(one("在49公里.如遇降雨落石將封閉道路")).toEqual([]); expect(one("在49公里.(3)遇颱風期間、地震、大雨、土石流、道路結冰時封閉")).toEqual([]); expect(one("在49公里.坍方封閉", { roadtype: "道路施工" })).toEqual([]); expect(one("在49公里.坍方封閉", { srcdetail: "熱心聽眾0926" })).toEqual([]);
    expect(one("在49公里.坍方封閉", { srcdetail: "熱心聽眾+新北交大" })).toMatchObject([{ area: "新北交大" }]); expect(one("在10公里.落石封閉", { areaNm: "(西濱快速)-台61線" })).toEqual([]);
  });
  it("全台都收，標出縣市；縣市不明的也留著", () => {
    expect(one("在49公里.坍方封閉", { x1: "121.6037", y1: "23.904" })).toMatchObject([{ county: "hualien" }]); expect(one("中專一線.坍方封閉", { srcdetail: "和平分局", areaNm: "臺中市-和平區" })).toMatchObject([{ county: "taichung", point: null }]); expect(one("某路坍方封閉", { srcdetail: "某工務段", areaNm: "(台北楓港)-台９線" })).toMatchObject([{ county: null }]);
  });
  it("不帶記者姓名和電話", () => { expect(JSON.stringify(one("在49公里.坍方封閉.洽02-2345-6789", { srcdetail: "信義交通分隊+臺北分臺記者-王小明" }))).not.toMatch(/王小明|2345/); });
  it("太久沒有新通報、空的、格式改了都是無法取得", async () => {
    expect(() => read(r("x", { modDttm: "2026-12-28 04:00:00.0" }))).toThrow("過舊"); expect(() => read()).toThrow(); expect(() => read({ a: 1 })).toThrow();
    let n = 0; const s = radioSource(async () => { n++; throw new Error("連不上"); }, () => NOW); expect(await s()).toEqual({ state: "unavailable" }); await s(); expect(n).toBe(3); /* 直連、轉送、TDX 各一次，失敗後一分鐘內不再試 */
    expect(await radioSource(async () => JSON.stringify({ result: [r("在49公里.內.木板")] }), () => NOW)()).toMatchObject({ state: "ok", items: [] });
  });
});
