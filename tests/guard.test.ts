import { describe, expect, it } from "vitest";
import { cleanEvent, guard, verdict } from "../scripts/collect/guard.ts";
import { scrub } from "../scripts/collect/pbs.ts";
import { event } from "./helpers.ts";
const F = "data/drafts/events/2027/a.json", run = (line: string, v: unknown = {}) => guard(line + "\0", () => JSON.stringify(v));
describe("自動提交把關", () => {
  it("只允許新增或修改草稿和狀態", () => {
    expect([run(`?? ${F}`), run(` M ${F}`), run(" M data/status/events.json")]).toEqual([[], [], []]);
    for (const f of ["src/lib/config.ts", "data/events/2027/a.json", "data/closures/2027/a.json", "data/rejected/events/2027/a.json", ".github/workflows/collect.yml", "data/drafts/../events/a.json"]) expect(run(` M ${f}`), f).toHaveLength(1);
    expect(run(` D ${F}`)).toHaveLength(1);
    expect([run("?? data/unverified/2026/a.json"), run(" D data/unverified/2026/a.json")]).toEqual([[], []]);
  });
  it("擋下電話和信箱，不誤判日期、時間、編號", () => {
    for (const s of ["洽 0912-345-678", "洽0912345678", "電話02-2345-6789", "(02)2345-6789", "03-123-4567", "a.b@example.com"]) expect(run(`?? ${F}`, { event: { name: s } }), s).toHaveLength(1);
    for (const s of ["2027-01-10-43f89c", "2026-11-04-pbs-11511040222", "2026-12-27T19:31:53+08:00", "台2線47K+800", "0620~1200", "https://a.test/?tel=0912345678"]) expect(run(`?? ${F}`, { a: s }), s).toEqual([]);
  });
  it("收集時先去掉電話、信箱和姓名", () => {
    expect(scrub("聯絡人：王小明 a@b.com")).toBe("聯絡人（姓名省略） （信箱省略）");
    const e = cleanEvent(event({ organizer: "王小明", venue: { name: "廣場 0912-345-678", city: "臺北市" } })); expect(e.organizer).toBeUndefined(); expect(e.venue.name).not.toContain("0912"); expect(cleanEvent(event({ organizer: "動感亞洲" })).organizer).toBe("動感亞洲");
  });
  it("單次失敗只警告；全部失敗或連續三次才算失敗", () => {
    const s = (ok: boolean, fails?: number) => ({ id: "x", name: "x", enabled: true, ok, count: 1, fails });
    expect([verdict([s(true), s(false, 1)]), verdict([s(true), s(false, 3)]), verdict([s(false, 1)]), verdict([])].map((v) => v.broken)).toEqual([false, true, true, true]);
  });
});
