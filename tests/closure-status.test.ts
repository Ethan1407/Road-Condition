import { describe, expect, it } from "vitest";
import { NOTICE_SOURCES } from "../scripts/collect/notices.ts";
import { localReminder, mergeStatus, type LocalStatus } from "../src/lib/closure-status.ts";
import { ms } from "../src/lib/time.ts";

const T = "2026-12-28T10:00:00+08:00", H = 3600_000, src = (id: string, ok = true) => ({ id, name: id, enabled: true, ok, count: 1 }), check = (event: string, url: string) => ({ event, date: "2027-01-10", title: "t", url, from: "x", diffs: [] });
const st = (o: Partial<LocalStatus>): LocalStatus => ({ at: T, sources: [], skipped: {}, updates: [], leads: [], ...o });
describe("GitHub 和使用者電腦的狀態", () => {
  it("只有連不上的來源改由電腦抓", () => { expect(NOTICE_SOURCES.filter((s) => s.local).map((s) => s.id)).toEqual(["tytraffic"]); });
  it("合併：電腦抓的來源蓋過舊的失敗紀錄，線索依日期排", () => {
    const m = mergeStatus(st({ sources: [src("heo"), src("tytraffic", false)], leads: [{ title: "a", url: "a", date: "2026-12-01" }] }), st({ sources: [src("tytraffic")], leads: [{ title: "b", url: "b", date: "2026-12-02" }] }))!;
    expect(m.sources.map((s) => [s.id, s.ok])).toEqual([["heo", true], ["tytraffic", true]]); expect(m.leads.map((l) => l.title)).toEqual(["b", "a"]);
  });
  it("電腦找到公告的活動，不再列在「還沒看到公告」", () => { const m = mergeStatus(st({ official: { checks: [], waiting: [{ id: "1", name: "甲", date: "2027-01-10" }, { id: "2", name: "乙", date: "2027-01-10" }] } }), st({ official: { checks: [check("甲", "u")], waiting: [] } }))!; expect(m.official!.waiting.map((w) => w.name)).toEqual(["乙"]); expect(m.official!.checks).toHaveLength(1); });
  it("缺一邊也能用", () => { expect(mergeStatus(null, null)).toBeNull(); expect(mergeStatus(null, st({}))).not.toBeNull(); });
  it("超過兩天沒成功才提醒", () => { expect(localReminder(null, ms(T))).toContain("還沒有抓過"); expect(localReminder(st({ okAt: T }), ms(T) + 48 * H)).toBeNull(); expect(localReminder(st({ okAt: T }), ms(T) + 73 * H)).toContain("3 天沒有更新"); });
});
