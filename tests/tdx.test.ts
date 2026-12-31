import { describe, expect, it } from "vitest";
import { mayCall, TDX_SOURCES, tdxDraft, usageOf, wktLines, type TdxEvent } from "../scripts/collect/tdx.ts";
import { draftSchema, type DraftFile } from "../src/lib/draft.ts";
import { ms } from "../src/lib/time.ts";

const NOW = "2026-12-28T09:00:00+08:00", [taipei, , , highway] = TDX_SOURCES;
const ev = (o: Partial<TdxEvent> = {}): TdxEvent => ({ EventID: "A1", EventTitle: "甲路銑鋪施工", Description: "道路封閉施工", EventType: 2, EffectiveTime: "2027-01-05T09:00:00+08:00", ExpireTime: "2027-01-06T17:00:00+08:00", Location: { CityRoad: { Roadways: [{ Road: "甲路", SectionStart: "乙路", SectionEnd: "丙街" }] } }, Impact: { Severity: 2, Regulations: [1], Duration: { OccurType: 0 } }, Source: "臺北市政府", ...o });
const ok = (e: TdxEvent, s = taipei as (typeof TDX_SOURCES)[number]) => { const d = tdxDraft(e, s, "2026-12-28", NOW); if ("skip" in d) throw new Error(d.skip); expect(draftSchema.safeParse(d).success).toBe(true); return d as DraftFile; };
const skip = (e: TdxEvent, s = taipei as (typeof TDX_SOURCES)[number]) => (tdxDraft(e, s, "2026-12-28", NOW) as { skip?: string }).skip;
describe("TDX 道路事件", () => {
  it("轉成草稿：路段寫成比對程式看得懂的格式，仍要人確認路線", () => { const d = ok(ev()); expect(d.excerpt).toContain("甲路(乙路至丙街)"); expect(d.closure).toMatchObject({ severity: "full", city: ["taipei"], category: "roadwork", windows: [{ start: "2027-01-05T09:00:00+08:00", end: "2027-01-06T17:00:00+08:00" }] }); expect(d.closure.segments[0]).toMatchObject({ geometry: null }); expect(d.closure.id).toMatch(/^2027-01-05-tdx-[0-9a-f]{16}$/); });
  it("每天固定時段，跨午夜分成兩段", () => { expect(ok(ev({ Impact: { Regulations: [1], Duration: { OccurType: 1, StartTime: "22:00", EndTime: "06:00" } } })).closure).toMatchObject({ windows: [], daily: { from: "2027-01-05", until: "2027-01-06", closed: [{ start: "00:00", end: "06:00" }, { start: "22:00", end: "24:00" }] } }); });
  it("只有起訖日期時不當成整段封閉", () => { const d = ok(ev({ ExpireTime: "2027-06-30T00:00:00", Impact: { Regulations: [2] } })); expect(d.closure).toMatchObject({ windows: [], severity: "partial" }); expect(d.issues[0]).toContain("沒有清楚的封閉時段"); });
  it("不收的：事故、沒封閉、汽車專用道路、已結束、外縣市、不知道在哪的省道", () => {
    expect(skip(ev({ EventType: 1 }))).toBeTruthy(); expect(skip(ev({ Description: "施工", Impact: { Regulations: [0] } }))).toBe("沒有封閉或管制"); expect(skip(ev({ EventTitle: "台64線封閉", Location: null }))).toBe("汽車專用道路");
    expect(skip(ev({ ExpireTime: "2026-12-27T17:00:00+08:00" }))).toBe("已結束"); expect(skip(ev({ Positions: "POINT(119 24)" }), highway)).toBe("座標不在台灣"); expect(ok(ev({ Positions: "POINT(120.68 24.14)" }), highway).closure.city).toEqual(["taichung"]); expect(skip(ev(), highway)).toContain("沒有座標");
  });
  it("範圍只當候選，座標不合理就不用", () => { expect(ok(ev({ Geometry: "LINESTRING(121.5 25.04, 121.51 25.04)" })).closure.segments[0]!.candidates).toMatchObject([{ extent: "approximate" }]); expect(wktLines("MULTILINESTRING((121 25,121.1 25),(121.2 25,121.3 25))")).toHaveLength(2); expect(wktLines("POINT(25 121)")).toEqual([]); expect(wktLines("<script>")).toEqual([]); });
  it("去掉電話、姓名和網頁標籤；不安全的網址不用", () => { const d = ok(ev({ Description: "<b>封閉</b> 聯絡人:王小明 0912-345-678", WebURL: "javascript:alert(1)" })); expect(JSON.stringify(d)).not.toMatch(/王小明|0912|<b>|javascript/); });
  it("每月用量到 80% 就停，換月歸零", () => { expect(usageOf({ month: "2026-11", calls: 700 }, ms(NOW))).toEqual({ month: "2026-12", calls: 0 }); expect(mayCall({ month: "2026-12", calls: 795 }, 5)).toBe(true); expect(mayCall({ month: "2026-12", calls: 796 }, 5)).toBe(false); });
});
