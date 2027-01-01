import { describe, expect, it } from "vitest";
import { addLog } from "../src/lib/live-log.ts";
import { readRadio } from "../src/lib/live-radio.ts";
import { readFeed } from "../src/lib/live.ts";
import { NOTICE_SOURCES } from "../scripts/collect/notices.ts";
import { allLevels, levelOf, LOCAL_SOURCES } from "../src/lib/coverage-levels.ts";
import type { CountyCode } from "../src/lib/counties.ts";
import { ms } from "../src/lib/time.ts";
const NOW = ms("2026-12-28T10:10:00+08:00"), i = (id: string, end: string | null, start = "2026-12-27T08:00:00+08:00") => ({ id, title: id, start, end });
describe("坍方與省道封閉紀錄", () => {
  it("上線前就結束的不記；結束時間後來才有的會補上；不會因為來源移除就消失", () => {
    const a = addLog([], [i("old", "2026-12-26T09:00:00+08:00"), i("a", null)], "2026-12-27"); expect(a.map((x) => x.id)).toEqual(["a"]);
    const b = addLog(a, [i("a", "2026-12-27T20:00:00+08:00")], "2026-12-27"); expect(b).toEqual([i("a", "2026-12-27T20:00:00+08:00")]); expect(addLog(b, [], "2026-12-27")).toEqual(b);
  });
  it("只存編號、標題和時間", () => { const x = { ...i("a", null), reason: "很長的原文", area: "某地" }; expect(Object.keys(addLog([], [x], "2026-12-27")[0]!)).toEqual(["id", "title", "start", "end"]); });
  it("取消的省道封閉用取消的時間當結束", () => {
    const e = { id: "THB-Bobe_634_1_2_20261228090000", updated: "2026-12-28T09:00:00+08:00", link: { "@href": "" }, summary: { "#text": "桃園市 復興區 台7線 48K。受損狀況/管制原因: 坍方" }, category: { "@term": "道路封閉" }, status: "Actual", msgType: "Cancel", effective: "2026/12/27 下午 05:00:00", expires: "2026/12/28 下午 06:00:00" }, f = { updated: "2026-12-28T10:02:00+08:00", entry: [e] };
    expect(readFeed(f, NOW).items).toEqual([]); expect(readFeed(f, NOW, true).items).toMatchObject([{ end: "2026-12-28T09:00:00+08:00" }]);
  });
  it("警廣已排除的用最後更新當結束", () => {
    const r = { UID: "1151228-1", srcdetail: "北分局", roadtype: "交通障礙", areaNm: "(北橫公路)-台７線", road: "", comment: "在49公里*0900北分局:排除*.落石", happendate: "2026-12-28", happentime: "08:00:00.0", modDttm: "2026-12-28 09:00:00.0", x1: "121.40469", y1: "24.67498", direction: "" };
    expect(readRadio({ result: [r] }, NOW).items).toEqual([]); expect(readRadio({ result: [r] }, NOW, true).items).toMatchObject([{ end: "2026-12-28T09:00:00+08:00" }]);
  });
  it("涵蓋等級：22 縣市都有，設定裡的地方來源都真的在收集，縣市也一致", () => {
    const at = "2027-01-01T19:13:16+08:00", all = { at, ok: Object.fromEntries(NOTICE_SOURCES.map((s) => [s.id, at])) };
    expect(allLevels(all)).toHaveLength(22); expect(levelOf("taipei", all)).toBe("full"); expect(levelOf("yunlin", all)).toBe("basic"); expect(levelOf("tainan", all)).toBe("full"); expect(levelOf("yilan", all)).toBe("partial"); // 宜蘭三種都看過，但來源是縣府綜合新聞
    for (const [c, list] of Object.entries(LOCAL_SOURCES) as [CountyCode, readonly { id: string }[]][]) for (const s of list) expect(NOTICE_SOURCES.find((n) => n.id === s.id)?.city, s.id).toBe(c);
  });
});
