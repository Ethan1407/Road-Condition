import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadDataset, split } from "../src/lib/dataset.ts";
import { closure, event } from "./helpers.ts";

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "road-")); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (rel: string, v: { id: string }) => { const f = path.join(root, rel, v.id + ".json"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const load = (drafts = false, allowTest = true) => loadDataset(root, { drafts, allowTest });
const draft = (o: Parameters<typeof closure>[0] = {}) => closure({ verification: "unverified", verifiedAt: undefined, ...o });

describe("資料集", () => {
  it("預設不包含草稿，只有明確要求才包含", () => {
    put("drafts/closures", draft()); put("drafts/events", event());
    expect(load().closures).toHaveLength(0); expect(load().events).toHaveLength(0); expect(load(true).draftIds).toHaveLength(2);
  });
  it("未審核的資料混進正式資料夾會失敗", () => { put("closures", draft()); expect(() => load()).toThrow("只能放已審核"); });
  it("測試資料混進 data 會失敗", () => { put("closures", closure()); expect(() => load(false, false)).toThrow("測試資料"); });
  it("被取代的公告必須存在", () => { put("closures", closure({ supersedes: ["test-x"] })); expect(() => load()).toThrow("找不到被取代的公告"); });
  it("草稿模式會檢查活動與封路狀態一致", () => { put("drafts/events", event({ closureStatus: "announced" })); expect(() => load(true)).toThrow("closureStatus"); });
  it("活動先核准、封路未核准時，顯示尚未公布", () => {
    put("events", event({ closureStatus: "announced" })); put("drafts/closures", draft({ eventId: "test-e" }));
    expect(load().events[0]!.closureStatus).toBe("not_announced"); expect(load(true).events[0]!.closureStatus).toBe("announced");
  });
  it("封路先核准、活動未核准時，不會連到不存在的活動", () => {
    put("closures", closure({ eventId: "test-e" })); put("drafts/events", event({ closureStatus: "announced" }));
    expect(load().closures[0]!.eventId).toBeUndefined();
  });
  it("依月份切分，被取代的不輸出", () => {
    put("closures", closure({ id: "test-old" })); put("closures", closure({ id: "test-new", supersedes: ["test-old"] })); put("events", event());
    const s = split(load());
    expect(s.closures["2026-12"]!.map((c) => c.id)).toEqual(["test-new"]); expect(s.closures["2027-01"]).toHaveLength(1); expect(s.index.eventMonths).toEqual(["2027-01"]);
  });
  it("專案裡的真實資料和草稿都通過驗證", () => { expect(() => loadDataset("data", { drafts: true })).not.toThrow(); expect(() => loadDataset("data", { drafts: false })).not.toThrow(); });
});
