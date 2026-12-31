import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toDraft, type DraftFile } from "../src/lib/draft.ts";
import { ReviewStore } from "../src/lib/review-store.ts";
import { ms } from "../src/lib/time.ts";
import { syncUnverified, whyNot } from "../src/lib/unverified.ts";
import { closure } from "./helpers.ts";

const ID = "2026-12-31-sample", BEFORE = ms("2026-12-30T10:00:00+08:00"), AFTER = ms("2027-01-02T10:00:00+08:00"), U = `unverified/2026/${ID}.json`, D = `drafts/closures/2026/${ID}.json`;
let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "unv-")); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const draft = (o: Partial<DraftFile["closure"]> = {}, issues: string[] = []): DraftFile => { const d = toDraft(closure({ id: ID })); return { issues, closure: { ...d.closure, ...o } }; };
const put = (rel: string, v: unknown) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); }, has = (rel: string) => fs.existsSync(path.join(root, rel));
const store = (now = BEFORE) => new ReviewStore(root, () => now), shown = (now = BEFORE) => store(now).publicData().closures.north?.months["2026-12"]?.map((c) => c.verification) ?? [], rev = () => store().list().drafts[0]!.rev;

describe("未確認公告自動公開", () => {
  it("前一天還沒審核就公開並標未確認；草稿留著等審核，重跑不重寫", () => {
    put(D, draft()); expect(syncUnverified(root, BEFORE).published).toEqual([ID]); expect(shown()).toEqual(["unverified"]); expect(has(D)).toBe(true); expect(store().list().unverified).toEqual([ID]);
    expect(syncUnverified(root, BEFORE)).toEqual({ published: [], removed: [] });
  });
  it("退回後立刻從網站移除，也不會再公開", () => { put(D, draft()); syncUnverified(root, BEFORE); store().reject(ID, rev(), "公告已撤回"); expect(has(U)).toBe(false); expect(shown()).toEqual([]); put(D, draft()); expect(syncUnverified(root, BEFORE).published).toEqual([]); });
  it("退回了但複本還在（還沒同步）時，網站也不顯示", () => { put(D, draft()); syncUnverified(root, BEFORE); const copy = fs.readFileSync(path.join(root, U), "utf8"); store().reject(ID, rev(), ""); put(U, JSON.parse(copy)); expect(shown()).toEqual([]); expect(syncUnverified(root, BEFORE).removed).toEqual([ID]); });
  it("核准後變成一般封路，只剩一筆", () => { put(D, draft()); syncUnverified(root, BEFORE); store().approve(store().list().drafts[0]!.file, rev()); expect(has(U)).toBe(false); expect(shown()).toEqual(["verified"]); });
  it("結束後仍沒審核的保留標示；結束後才退回也會移除", () => { put(D, draft()); syncUnverified(root, BEFORE); expect(syncUnverified(root, AFTER).removed).toEqual([]); expect(shown(AFTER)).toEqual(["unverified"]); store(AFTER).reject(ID, rev(), ""); expect(shown(AFTER)).toEqual([]); });
  it("公開後草稿被改成不符合條件，就撤下", () => { put(D, draft()); syncUnverified(root, BEFORE); put(D, draft({ status: "cancelled" })); expect(syncUnverified(root, BEFORE).removed).toEqual([ID]); });
  it("不符合條件的都不公開", () => {
    const seg = draft().closure.segments[0]!, no = (d: DraftFile, now = BEFORE, approved = [] as ReturnType<typeof closure>[]) => whyNot(d, { now, approved, rejected: new Set() }).length > 0;
    expect(no(draft())).toBe(false);
    expect([draft({ basis: "organizer", status: "estimated" }), draft({ windows: [] }), draft({ segments: [{ ...seg, geometry: null }] }), draft({ segments: [{ ...seg, extent: "approximate" }] }), draft({ segments: [{ ...seg, problem: "不確定" }] }), draft({}, ["兩個來源日期不同"]), draft({ sources: [] })].map((d) => no(d))).toEqual(Array(7).fill(true));
    expect(no(draft(), ms("2026-12-28T10:00:00+08:00"))).toBe(true); expect(no(draft(), AFTER)).toBe(true); expect(no(draft(), BEFORE, [closure({ id: "2026-12-31-other" })])).toBe(true);
  });
  it("data/unverified 混進別的資料會讓建置失敗", () => { put(U, closure({ id: ID })); expect(() => shown()).toThrow("只能放未審核的政府公告"); });
});
