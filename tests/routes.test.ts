import { describe, expect, it } from "vitest";
import { AUTO, fillRoutes, parseRoutes, RouteFinder, roadKey } from "../scripts/collect/routes.ts";
import { draftSchema, newDraft, type DraftFile } from "../src/lib/draft.ts";
import type { LngLat } from "../src/lib/gpx.ts";
import type { Way } from "../src/lib/roads.ts";
import { ms } from "../src/lib/time.ts";
import { whyNot } from "../src/lib/unverified.ts";

let id = 0; const way = (name: string, line: LngLat[]): Way => ({ id: ++id, name, cycle: false, line }), X = 121.5, Y = 25;
/** 東西向的甲乙路，和三條南北向道路相交；中間那段故意繞一個彎 */
const town = (x = X) => [way("甲乙路一段", [[x, Y], [x + 0.005, Y + 0.002], [x + 0.01, Y]]), way("甲乙路一段", [[x + 0.01, Y], [x + 0.02, Y]]), way("東方路", [[x, Y - 0.01], [x, Y], [x, Y + 0.01]]), way("西方街", [[x + 0.01, Y - 0.01], [x + 0.01, Y]]), way("遠方路", [[x + 0.1, Y], [x + 0.1, Y + 0.01]])];
const texts = (s: string) => parseRoutes(s).map((r) => [r.road, r.from, r.to].join(" "));

describe("從公告讀出路段", () => {
  it("常見寫法", () => {
    expect(texts("管制路段:臺北市中正區牯嶺街(南海路至寧波西街段)。管制期間牯嶺街(南海路至寧波西街段)全線封閉")).toEqual(["牯嶺街 南海路 寧波西街"]);
    expect(texts("將封閉中和路(中山路二段至泰和街)及連城路(中山路2段至景平路)")).toEqual(["中和路 中山路二段 泰和街", "連城路 中山路二段 景平路"]);
    expect(texts("武昌街1段.中華路1段~博愛路.封閉施工")).toEqual(["武昌街一段 中華路一段 博愛路"]);
    expect(texts("管制市府路（松高路至松壽路）全線車道")).toEqual(["市府路 松高路 松壽路"]);
    expect(texts("辦理中和區橋和路(華中橋至中山路2段332巷)銑鋪")).toEqual(["橋和路 華中橋 中山路二段332巷"]);
  });
  it("改道路線和只有路名的不算", () => { expect(texts("請改道景平路(甲乙路至東方路)。管制仁愛路、信義路")).toEqual([]); });
  it("段號統一", () => { expect(roadKey("台灣大道 2段")).toBe("臺灣大道二段"); });
});
describe("對到地圖", () => {
  const f = new RouteFinder([...town()]);
  it("沿著同名道路走，不用直線", () => { const [m] = f.find({ road: "甲乙路", from: "東方路", to: "西方街" }); expect(m!.lines).toEqual([[[X, Y], [X + 0.005, Y + 0.002], [X + 0.01, Y]]]); });
  it("分隔的雙向道路兩側都要有", () => { const y = Y + 0.0004, f2 = new RouteFinder([...town(), way("甲乙路一段", [[X, y], [X + 0.005, y + 0.002], [X + 0.01, y]])]); const m = f2.find({ road: "甲乙路", from: "東方路", to: "西方街" }); expect(m).toHaveLength(1); expect(m[0]!.lines).toHaveLength(2); });
  it("路名不存在、沒有相交都對不到", () => { expect(f.find({ road: "甲乙路", from: "東方路", to: "不存在路" })).toEqual([]); expect(f.find({ road: "甲乙路", from: "東方路", to: "遠方路" })).toEqual([]); });
  const draft = (excerpt: string): DraftFile => { const d = newDraft("2027-01-09-td-abc", "2027-01-09"); return { excerpt, issues: ["請對照原公告的起訖點畫線"], closure: { ...d.closure, title: "練習", city: ["taipei"], windows: [{ start: "2027-01-10T05:00:00+08:00", end: "2027-01-10T09:00:00+08:00" }], sources: [{ name: "練習", url: "https://example.com", fetchedAt: "2027-01-09T05:00:00+08:00" }], segments: [{ name: "練習", geometry: null, problem: "請依公告的起訖點畫線", extent: "approximate", level: "ground", direction: "unknown" }] } }; };
  it("填進草稿，但仍要人確認，不會自動公開", () => {
    const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。"), f)!; expect(r).toMatchObject({ matched: 1, missed: [] }); expect(draftSchema.safeParse(r.draft).success).toBe(true);
    expect(r.draft.issues).toEqual([]); expect(r.draft.closure.segments).toMatchObject([{ name: "甲乙路（東方路至西方街）", problem: AUTO, geometry: { type: "LineString" } }]);
    expect(whyNot(r.draft, { now: ms("2027-01-09T10:00:00+08:00"), approved: [], rejected: new Set() })).toEqual(["路段沒有確實對到地圖"]);
    expect(fillRoutes(r.draft, f)).toBeNull();
  });
  it("部分對不到就標出來；全部對不到不改草稿", () => { const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。封閉丙丁路(東方路至西方街)。"), f)!; expect(r.draft.closure.segments[1]).toMatchObject({ geometry: null, problem: "道路資料對不到「丙丁路」，請手動畫線" }); expect(fillRoutes(draft("封閉丙丁路(東方路至西方街)。"), f)).toBeNull(); });
  it("不同縣市有同名路口就列候選，不自己選", () => { const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。"), new RouteFinder([...town(), ...town(121.3)]))!; expect(r.draft.closure.segments[0]).toMatchObject({ geometry: null }); expect(r.draft.closure.segments[0]!.candidates).toHaveLength(2); });
});
