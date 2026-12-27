import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSections, pointsIn, River, type Landmarks } from "../scripts/collect/river.ts";
import { AUTO, fillRoutes, RouteFinder } from "../scripts/collect/routes.ts";
import { draftSchema, newDraft, type DraftFile } from "../src/lib/draft.ts";
import { ms } from "../src/lib/time.ts";
import { whyNot } from "../src/lib/unverified.ts";

const data = JSON.parse(fs.readFileSync("scripts/collect/landmarks.json", "utf8")) as Landmarks, river = new River(data), roads = new RouteFinder([]);
const find = (s: string) => parseSections(s).map((x) => river.find(x).map((f) => f.along)), names = (s: string, end?: "first") => [...new Set(pointsIn(s, s, data.points, end).map((p) => p.name))];
const draft = (excerpt: string): DraftFile => { const d = newDraft("2027-01-09-heo-abc", "2027-01-09"); return { excerpt, issues: [], closure: { ...d.closure, title: "練習", category: "riverside", city: ["taipei"], windows: [{ start: "2027-01-10T05:00:00+08:00", end: "2027-01-10T09:00:00+08:00" }], sources: [{ name: "練習", url: "https://example.com", fetchedAt: "2027-01-09T05:00:00+08:00" }], segments: [{ name: "練習", geometry: null, problem: "請依公告的起訖點畫線", extent: "approximate", level: "riverside", direction: "unknown" }] } }; };

describe("地標對照表", () => {
  it("座標都在臺北一帶，每種地標都有，沒有電話", () => { expect(data.points.every(({ p }) => p[0] > 121.4 && p[0] < 121.7 && p[1] > 24.9 && p[1] < 25.2)).toBe(true); expect(new Set(data.points.map((p) => p.kind)).size).toBe(3); expect(JSON.stringify(data.points)).not.toMatch(/0\d-?\d{7}|09\d{8}/); expect(data.sources).toHaveLength(4); });
  it("疏散門的各種寫法", () => { expect(names("淡三號堤外機車道")).toEqual(["淡3"]); expect(names("新3-2華翠")).toEqual(["新3-2"]); expect(names("迎風河濱公園7號疏散門前方")).toEqual(["基7"]); expect(names("大直橋下及迎風河濱公園7號疏散門前方")).toEqual(["基7"]); });
  it("橋名少一個「大」字也對得到，但不會對到名稱裡的一部分", () => { expect(names("華翠橋下游", "first")).toEqual(["華翠大橋"]); expect(names("基隆河左岸新生高架橋")).toEqual(["新生高架道路"]); expect(names("不存在的小中山橋")).toEqual([]); });
  it("場地要知道是哪個公園", () => { expect(names("迎風河濱溜冰場")).toEqual(["溜冰場"]); expect(pointsIn("溜冰場", "溜冰場", data.points)).toEqual([]); });
});
describe("河濱公告對路線", () => {
  it("左右岸、公園都分得出來", () => { expect(find("基隆河左岸新生高架橋至中山橋間自行車道")).toEqual([["基隆河河濱自行車道(左岸)"]]); expect(find("基隆河右岸大直橋至中山橋間自行車道")).toEqual([["基隆河河濱自行車道(右岸)"]]); expect(find("彩虹河濱公園河道區麥帥二橋下至下游網球場旁自行車道")).toEqual([["基隆河河濱自行車道(右岸)"]]); });
  it("沒寫哪一岸就有兩個結果，不自己選", () => { expect(find("大直橋至中山橋間自行車道")[0]).toHaveLength(2); expect(fillRoutes(draft("大直橋至中山橋間自行車道封閉"), roads, river)!.draft.closure.segments[0]).toMatchObject({ geometry: null, candidates: [{}, {}] }); });
  it("另一岸的兩座橋太近而沒有線段時，也不能當成確定", () => { expect(fillRoutes(draft("新生高架橋至中山橋間自行車道封閉"), roads, river)!.draft.closure.segments[0]).toMatchObject({ geometry: null, candidates: [{}] }); });
  it("地標對不到、日期時間都不算", () => { expect(find("寶橋下至某某抽水站自行車道")).toEqual([[]]); expect(parseSections("11月14日至11月15日自行車道封閉")).toEqual([]); expect(fillRoutes(draft("木新路抽水站至遊戲場堤外自行車道"), roads, river)).toBeNull(); });
  it("兩端都是橋：位置準，但仍要人確認", () => { const d = fillRoutes(draft("基隆河左岸新生高架橋至中山橋間自行車道封閉"), roads, river)!.draft; expect(draftSchema.safeParse(d).success).toBe(true); expect(d.closure.segments[0]).toMatchObject({ extent: "exact", problem: AUTO, geometry: { type: "LineString" } }); expect(whyNot(d, { now: ms("2027-01-09T10:00:00+08:00"), approved: [], rejected: new Set() })).toEqual(["路段沒有確實對到地圖"]); });
  it("場地只有概略位置；封汽機車道時只列候選", () => { expect(fillRoutes(draft("迎風河濱溜冰場至大直橋河道區自行車道封閉"), roads, river)!.draft.closure.segments[0]).toMatchObject({ extent: "approximate" }); expect(fillRoutes(draft("萬板橋下至華翠橋下水防道路封閉"), roads, river)!.draft.closure.segments[0]).toMatchObject({ geometry: null, candidates: [{}] }); });
});
