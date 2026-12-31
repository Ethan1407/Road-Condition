import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confidence, dueSoon, firstDate, inspect, newDraft, similarTo, toDraft, type DraftFile } from "../src/lib/draft.ts";
import { ReviewStore } from "../src/lib/review-store.ts";
import type { Closure } from "../src/lib/schema.ts";
import { closure, event } from "./helpers.ts";

const TODAY = "2026-12-27";
const base = toDraft(closure({ id: "2027-01-10-sample", windows: [{ start: "2027-01-10T06:00:00+08:00", end: "2027-01-10T10:00:00+08:00" }] })).closure;
const draft = (o: Partial<DraftFile["closure"]> = {}, f: Partial<DraftFile> = {}): DraftFile => ({ issues: [], ...f, closure: { ...base, ...o } });
const seg = base.segments[0]!;
const blocked = (d: DraftFile) => inspect(d, { today: TODAY }).blocking.join("\n");

describe("審核規則", () => {
  it("完整的草稿可以核准", () => { expect(blocked(draft())).toBe(""); expect(confidence(draft(), TODAY)).toBe("high"); });
  it.each<[string, DraftFile, string]>([
    ["沒有時間", draft({ windows: [] }), "沒有封閉時間"], ["結束早於開始", draft({ windows: [{ start: "2027-01-10T10:00:00+08:00", end: "2027-01-10T06:00:00+08:00" }] }), "結束時間"],
    ["時間沒填完", draft({ windows: [{ start: "2027-01-10T10:00:00+08:00", end: "" }] }), "沒有填完"], ["沒有路段", draft({ segments: [] }), "沒有路段"],
    ["路段沒有線", draft({ segments: [{ ...seg, geometry: null }] }), "「測試路」還沒有路線"], ["日期太早", draft({ windows: [{ start: "2020-01-10T06:00:00+08:00", end: "2020-01-10T10:00:00+08:00" }] }), "日期"],
    ["日期太遠", draft({ windows: [{ start: "2030-01-10T06:00:00+08:00", end: "2030-01-10T10:00:00+08:00" }] }), "日期"], ["在海上", draft({ segments: [{ ...seg, geometry: { type: "LineString", coordinates: [[119, 24], [119.01, 24]] } }] }), "台灣的縣市範圍"],
    ["沒有來源", draft({ sources: [] }), "來源"], ["沒有縣市", draft({ city: [] }), "縣市"], ["主辦單位卻標成已公告", draft({ basis: "organizer" }), "政府"], ["沒有名稱", draft({ title: " " }), "名稱"],
  ])("%s 不能核准", (_, d, word) => { expect(blocked(d)).toContain(word); expect(confidence(d, TODAY)).toBe("low"); });
  it("路段自己的時間也會檢查", () => { expect(blocked(draft({ segments: [{ ...seg, windows: [{ start: "2027-01-10T10:00:00+08:00", end: "2027-01-10T06:00:00+08:00" }] }] }))).toContain("測試路"); });
  it("概略範圍或抽取時有疑問：可以核准，但信心中等", () => { expect(confidence(draft({ segments: [{ ...seg, extent: "approximate" }] }), TODAY)).toBe("medium"); expect(confidence(draft({}, { issues: ["可能是錯字"] }), TODAY)).toBe("medium"); });
  it("超過 7 天的連續時段只提醒", () => { const r = inspect(draft({ windows: [{ start: "2027-01-10T06:00:00+08:00", end: "2027-02-10T06:00:00+08:00" }] }), { today: TODAY }); expect(r.blocking).toEqual([]); expect(r.warnings.join()).toContain("天"); });
  it("排序日期取最早的時段；每日管制取起始日", () => { expect(firstDate(draft())).toBe("2027-01-10"); expect(firstDate(draft({ windows: [], daily: { from: "2026-11-09", until: null, closed: [{ start: "00:00", end: "08:00" }] } }))).toBe("2026-11-09"); expect(firstDate(draft({ windows: [] }))).toBeNull(); });
  it("明天或今天有封路要提醒，更遠的和已結束的不用", () => {
    const on = (a: string, b: string) => dueSoon(draft({ windows: [{ start: `${a}T06:00:00+08:00`, end: `${b}T10:00:00+08:00` }] }), TODAY);
    expect(on("2026-12-28", "2026-12-28")).toBe(true); expect(on("2026-12-20", "2027-01-02")).toBe(true); expect(on("2026-12-29", "2026-12-29")).toBe(false); expect(on("2026-12-26", "2026-12-26")).toBe(false);
  });
  it("找出可能重複的封路：同來源或同名又同日", () => {
    const old = closure({ id: "test-old", title: "測試封路", windows: base.windows, sources: [{ ...base.sources[0]!, url: "https://example.com/other" }] });
    expect(similarTo(draft(), [old]).map((c) => c.id)).toEqual(["test-old"]); expect(similarTo(draft({ title: "完全無關的工程" }), [old])).toEqual([]);
  });
  it("空白草稿不能核准", () => { expect(inspect(newDraft("2027-01-10-manual-1", TODAY), { today: TODAY }).blocking.length).toBeGreaterThan(2); });
});

describe("存檔", () => {
  let root: string, store: ReviewStore;
  const file = (rel: string) => path.join(root, rel), exists = (rel: string) => fs.existsSync(file(rel)), read = <T,>(rel: string) => JSON.parse(fs.readFileSync(file(rel), "utf8")) as T;
  const put = (rel: string, v: unknown) => { fs.mkdirSync(path.dirname(file(rel)), { recursive: true }); fs.writeFileSync(file(rel), JSON.stringify(v)); };
  const D = "drafts/closures/2027/2027-01-10-sample.json", A = "closures/2027/2027-01-10-sample.json", R = "rejected/closures/2027/2027-01-10-sample.json";
  // 放在專案裡，路徑才會含中文，和實際使用情況相同
  beforeEach(() => { root = fs.mkdtempSync(path.resolve("test-results-審核-")); store = new ReviewStore(root, () => Date.parse("2026-12-27T10:00:00+08:00")); put(D, draft()); });
  afterEach(() => { const rm = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) rm(p); else fs.unlinkSync(p); } fs.rmdirSync(d); }; rm(root); });
  const rev = () => store.list().drafts[0]!.rev;

  it("核准：移到正式資料、記下時間，草稿消失", () => {
    store.approve(draft({ title: "改過的名稱" }), rev());
    expect(exists(D)).toBe(false); expect(read<Closure>(A)).toMatchObject({ title: "改過的名稱", verification: "verified", verifiedAt: "2026-12-27T10:00:00+08:00" });
  });
  it("核准後不留下草稿專用欄位", () => { store.approve(draft({ segments: [{ ...seg, candidates: [{ label: "甲", geometry: seg.geometry! }], problem: "x" }] }, { excerpt: "片段", issues: ["y"] }), rev()); expect(JSON.stringify(read(A))).not.toMatch(/candidates|problem|excerpt|issues|片段/); });
  it("不完整的草稿在伺服器端也擋下，檔案不變", () => { expect(() => store.approve(draft({ windows: [] }), rev())).toThrow("沒有封閉時間"); expect(exists(D)).toBe(true); expect(exists(A)).toBe(false); });
  it("檔案被別的程式改過時不覆蓋", () => { const old = rev(); put(D, draft({ title: "排程更新的內容" })); expect(() => store.save(draft({ title: "我的修改" }), old)).toThrow("已經變動"); expect(read<DraftFile>(D).closure.title).toBe("排程更新的內容"); });
  it("儲存草稿：可以存不完整的內容", () => { store.save(draft({ windows: [] }), rev()); expect(read<DraftFile>(D).closure.windows).toEqual([]); });
  it("退回：留下紀錄和理由，可以復原", () => { store.reject("2027-01-10-sample", rev(), "不影響自行車"); expect(exists(D)).toBe(false); expect(read(R)).toMatchObject({ rejected: { reason: "不影響自行車", at: "2026-12-27T10:00:00+08:00" } }); store.restore("2027-01-10-sample"); expect(exists(D)).toBe(true); expect(exists(R)).toBe(false); expect(read(D)).not.toHaveProperty("rejected"); });
  it("標為重複：記下是哪一筆的重複", () => { put("closures/2027/2027-01-10-other.json", closure({ id: "2027-01-10-other" })); store.reject("2027-01-10-sample", rev(), "重複", "2027-01-10-other"); expect(read(R)).toMatchObject({ rejected: { duplicateOf: "2027-01-10-other" } }); });
  it("標為取代舊資料：網站上只剩新的", () => {
    put("closures/2027/2027-01-08-old.json", closure({ id: "2027-01-08-old" })); store.approve(draft({ supersedes: ["2027-01-08-old"] }), rev());
    expect(read<Closure>(A).supersedes).toEqual(["2027-01-08-old"]); expect(store.publicData().closures.north!.months["2027-01"]!.map((c) => c.id)).toEqual(["2027-01-10-sample"]);
  });
  it("取代不存在的資料會失敗並復原", () => { expect(() => store.approve(draft({ supersedes: ["2020-nope"] }), rev())).toThrow("2020-nope"); expect(exists(A)).toBe(false); expect(exists(D)).toBe(true); });
  it("核准有活動的封路時，活動的封路狀態一起更新；移回草稿時還原", () => {
    put("events/2027/2027-race.json", event({ id: "2027-race" })); store.approve(draft({ eventId: "2027-race" }), rev()); expect(store.publicData().events["2027-01"]![0]!.closureStatus).toBe("announced");
    store.reopen("2027-01-10-sample"); expect(exists(A)).toBe(false); expect(exists(D)).toBe(true); expect(store.publicData().events["2027-01"]![0]!.closureStatus).toBe("not_announced");
    expect(read<{ closure: object }>(D).closure).not.toHaveProperty("verifiedAt");
  });
  it("新增：編號不重複，預設不能核准", () => { const a = store.create(), b = store.create(); expect(a).not.toBe(b); expect(store.list().drafts).toHaveLength(3); });
  it("不能用編號跳出資料夾", () => { for (const id of ["../../package", "a/b", "..", "A B"]) expect(() => store.reject(id, "x", "y")).toThrow("編號"); });
  it("片段過長或混入多餘欄位時不能存", () => { expect(() => store.save(draft({}, { excerpt: "字".repeat(1001) }), rev())).toThrow(); expect(() => store.save({ ...draft(), extra: 1 } as DraftFile, rev())).toThrow(); });
});
