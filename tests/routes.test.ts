import { describe, expect, it } from "vitest";
import { AUTO, fillRoutes, GATES, parseRoutes, RouteFinder, roadKey, wholeRoads } from "../scripts/collect/routes.ts";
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
  it("車道、往某方向、省道公里數的寫法", () => {
    expect(texts("管制「高鐵南路二段南下慢車道(自公園路起至文德路)」")).toEqual(["高鐵南路二段 公園路 文德路"]);
    expect(texts("辦理淡金路往淡水方向(八勢路至八勢一街)銑鋪")).toEqual(["淡金路 八勢路 八勢一街"]);
    expect(texts("16K+535 (中正東路一段與鼻頭街、平遠街交叉路口)~15K+323(中正東路一段與坪頂路交叉路口)")).toEqual(["中正東路一段 鼻頭街 坪頂路"]);
  });
  it("沒寫起訖點時找出是哪條路；只管制路口、停車的不算", () => {
    const has = (n: string) => ["泉源路", "吳興街260巷", "吳興街284巷18弄", "至善路", "中社路", "仰德大道", "至誠路", "縣民大道"].includes(n);
    expect(wholeRoads("北投泉源路邊坡崩坍封路", "", has)).toEqual(["泉源路"]); expect(wholeRoads("吳興街260巷及284巷18弄排水改善", "分段封閉", has)).toEqual(["吳興街260巷", "吳興街284巷18弄"]);
    expect(wholeRoads("二鐵賽交管", "管制範圍(含):至善路、中社路等", has)).toEqual(["至善路", "中社路"]); expect(wholeRoads("假日交管", "管制地點:仰德大道+至誠路口", has)).toEqual(["仰德大道"]);
    expect(wholeRoads("耶誕城交管", "縣民大道禁止左轉", has)).toEqual([]);
  });
  it("段號統一", () => { expect(roadKey("台灣大道 2段")).toBe("臺灣大道二段"); });
});
describe("對到地圖", () => {
  const f = new RouteFinder([...town()]);
  it("沿著同名道路走，不用直線", () => { const [m] = f.find({ road: "甲乙路", from: "東方路", to: "西方街" }); expect(m!.lines).toEqual([[[X, Y], [X + 0.005, Y + 0.002], [X + 0.01, Y]]]); });
  it("分隔的雙向道路兩側都要有", () => { const y = Y + 0.0004, f2 = new RouteFinder([...town(), way("甲乙路一段", [[X, y], [X + 0.005, y + 0.002], [X + 0.01, y]])]); const m = f2.find({ road: "甲乙路", from: "東方路", to: "西方街" }); expect(m).toHaveLength(1); expect(m[0]!.lines).toHaveLength(2); });
  it("橋從路的上方跨過、沒有共同節點時，用實際交點", () => { const f2 = new RouteFinder([...town(), way("高橋", [[X + 0.015, Y - 0.01], [X + 0.015, Y + 0.01]])]); const [m] = f2.find({ road: "甲乙路", from: "西方街", to: "高橋" }); expect(m!.lines[0]!.at(-1)![0]).toBeCloseTo(X + 0.015, 6); });
  it("路名不存在、沒有相交都對不到", () => { expect(f.find({ road: "甲乙路", from: "東方路", to: "不存在路" })).toEqual([]); expect(f.find({ road: "甲乙路", from: "東方路", to: "遠方路" })).toEqual([]); });
  const draft = (excerpt: string): DraftFile => { const d = newDraft("2027-01-09-td-abc", "2027-01-09"); return { excerpt, issues: ["請對照原公告的起訖點畫線"], closure: { ...d.closure, title: "練習", city: ["taipei"], windows: [{ start: "2027-01-10T05:00:00+08:00", end: "2027-01-10T09:00:00+08:00" }], sources: [{ name: "練習", url: "https://example.com", fetchedAt: "2027-01-09T05:00:00+08:00" }], segments: [{ name: "練習", geometry: null, problem: "請依公告的起訖點畫線", extent: "approximate", level: "ground", direction: "unknown" }] } }; };
  it("填進草稿，但仍要人確認，不會自動公開", () => {
    const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。"), f)!; expect(r).toMatchObject({ matched: 1, missed: [] }); expect(draftSchema.safeParse(r.draft).success).toBe(true);
    expect(r.draft.issues).toEqual([]); expect(r.draft.closure.segments).toMatchObject([{ name: "甲乙路（東方路至西方街）", problem: AUTO, geometry: { type: "LineString" } }]);
    expect(whyNot(r.draft, { now: ms("2027-01-09T10:00:00+08:00"), approved: [], rejected: new Set() })).toEqual(["路段沒有確實對到地圖"]);
    expect(fillRoutes(r.draft, f)).toBeNull();
  });
  it("部分對不到就標出來；全部對不到不改草稿", () => { const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。封閉丙丁路(東方路至西方街)。"), f)!; expect(r.draft.closure.segments[1]).toMatchObject({ geometry: null, problem: "道路資料對不到「丙丁路」，請手動畫線" }); expect(fillRoutes(draft("封閉丙丁路(東方路至西方街)。"), f)).toBeNull(); });
  it("只有路名時列出整條當候選，標成概略，不直接填", () => { const r = fillRoutes({ ...draft("辦理封閉"), closure: { ...draft("").closure, title: "東方路封閉" } }, f)!; expect(r.matched).toBe(0); expect(draftSchema.safeParse(r.draft).success).toBe(true); expect(r.draft.closure.segments[0]).toMatchObject({ geometry: null, name: "東方路", candidates: [{ extent: "approximate" }] }); });
  it("疏散門管制說明沒有路線可畫；另外封匝道要提醒", () => { const g = fillRoutes(draft("全市疏散門只出不進"), f)!; expect(g.draft.closure.segments[0]).toMatchObject({ geometry: null, problem: GATES }); expect(fillRoutes(g.draft, f)).toBeNull(); expect(fillRoutes(draft("封閉甲乙路(東方路至西方街)。施工期間將封閉匝道"), f)!.draft.issues.join()).toContain("匝道"); });
  it("不同縣市有同名路口就列候選，不自己選", () => { const r = fillRoutes(draft("封閉甲乙路(東方路至西方街)。"), new RouteFinder([...town(), ...town(121.3)]))!; expect(r.draft.closure.segments[0]).toMatchObject({ geometry: null }); expect(r.draft.closure.segments[0]!.candidates).toHaveLength(2); });
});
