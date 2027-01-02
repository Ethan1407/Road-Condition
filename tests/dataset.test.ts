import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadDataset, split } from "../src/lib/dataset.ts";
import { activeBetween, inMonths } from "../src/lib/closures.ts";
import { regionOf, REGION_NAMES } from "../src/lib/counties.ts";
import type { Closure } from "../src/lib/schema.ts";
import { closure, event } from "./helpers.ts";

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "road-")); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (rel: string, v: { id: string }) => { const f = path.join(root, rel, v.id + ".json"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(rel === "drafts/closures" ? wrap(v) : rel === "drafts/events" ? { issues: [], event: v } : v)); };
const wrap = (c: object) => ({ issues: [], closure: Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith("verif"))) });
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
  it("被取代的舊公告還是草稿時，正式建置照常通過", () => {
    put("closures", closure({ supersedes: ["test-old"] })); put("drafts/closures", draft({ id: "test-old", status: "cancelled" }));
    expect(load().closures.map((c) => c.id)).toEqual(["test-c"]);
  });
  it("活動的封路狀態由封路資料決定，寫錯也會被更正", () => { put("events", event({ closureStatus: "announced" })); expect(load().events[0]!.closureStatus).toBe("not_announced"); });
  it("還缺時間或路線的草稿不會讓預覽失敗，只是不顯示", () => { put("drafts/closures", draft({ windows: [] })); expect(load(true).closures).toEqual([]); });
  it("活動先核准、封路未核准時，顯示尚未公布", () => {
    put("events", event({ closureStatus: "announced", startDate: "2026-12-31" })); put("drafts/closures", draft({ eventId: "test-e" }));
    expect(load().events[0]!.closureStatus).toBe("not_announced"); expect(load(true).events[0]!.closureStatus).toBe("announced");
  });
  it("活動當天沒有管制時段會失敗，避免「看封路」打開空白地圖", () => {
    put("events", event({ closureStatus: "announced", startDate: "2026-12-20" })); put("closures", closure({ eventId: "test-e" }));
    expect(() => load()).toThrow("當天沒有任何管制時段");
  });
  it("封路先核准、活動未核准時，不會連到不存在的活動", () => {
    put("closures", closure({ eventId: "test-e" })); put("drafts/events", event({ closureStatus: "announced" }));
    expect(load().closures[0]!.eventId).toBeUndefined();
  });
  it("缺縣市的活動草稿不會讓預覽失敗，只是不顯示", () => { put("drafts/events", event({ venue: { name: "待公布" } })); expect(load(true).events).toEqual([]); });
  it("橫跨 4 個月以上的封路只放在 open.json，月份仍然列出", () => {
    put("closures", closure()); const d = load(), base = d.closures[0]!, mk = (id: string, end: string) => ({ ...base, id, windows: [{ start: "2027-01-05T08:00:00+08:00", end }], segments: base.segments.map((g) => ({ ...g, windows: undefined })), daily: undefined, supersedes: undefined });
    const s = split({ ...d, closures: [mk("a-long", "2027-04-05T18:00:00+08:00"), mk("a-short", "2027-02-05T18:00:00+08:00")] as never });
    expect(s.closures.north!.open.map((c) => c.id)).toEqual(["a-long"]); expect(s.index.regions.north).toEqual({ months: ["2027-01", "2027-02"], open: true }); expect(s.index.lastMonth).toBe("2027-04");
    expect(Object.values(s.closures.north!.months).map((v) => v.map((c) => c.id))).toEqual([["a-short"], ["a-short"], [], []]);
  });
  it("跨區的封路每一區都有一份，其他區沒有", () => {
    put("closures", closure()); const d = load(), s = split({ ...d, closures: [{ ...d.closures[0]!, city: ["new_taipei", "yilan"] }] as never });
    expect(Object.keys(s.closures).sort()).toEqual(["east", "north"]); expect(Object.keys(s.index.regions).sort()).toEqual(["east", "north"]);
  });
  it("合併掉的活動不能還留著另一筆", () => {
    put("events", event({ id: "test-new", aliases: ["test-e"] })); expect(load().events).toHaveLength(1); put("events", event()); expect(() => load()).toThrow("還有另一筆資料");
  });
  it("依月份切分，被取代的不輸出", () => {
    put("closures", closure({ id: "test-old" })); put("closures", closure({ id: "test-new", supersedes: ["test-old"] })); put("events", event());
    const s = split(load());
    expect(s.closures.north!.months["2026-12"]!.map((c) => c.id)).toEqual(["test-new"]); expect(s.closures.north!.months["2027-01"]).toHaveLength(1); expect(s.index.eventMonths).toEqual(["2027-01"]);
  });
  it("專案裡的真實資料和草稿都通過驗證", () => { expect(() => loadDataset("data", { drafts: true })).not.toThrow(); expect(() => loadDataset("data", { drafts: false })).not.toThrow(); });
  it("正式建置會清掉先前預覽留下的草稿", () => {
    // 放在專案裡，路徑才會含中文，重現 rmSync 無聲失敗的情況
    const cwd = fs.mkdtempSync(path.resolve("test-results-中文-"));
    const list = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? list(path.join(dir, d.name)) : [path.join(dir, d.name)]));
    try {
      for (const [k, v] of [["closures", draft()], ["events", event({ startDate: "2026-12-31" })]] as const) { fs.mkdirSync(path.join(cwd, "data/drafts", k), { recursive: true }); fs.writeFileSync(path.join(cwd, "data/drafts", k, "x.json"), JSON.stringify(k === "closures" ? wrap({ ...v, id: "sample" }) : { issues: [], event: { ...v, id: "sample" } })); }
      fs.mkdirSync(path.join(cwd, "node_modules/maplibre-gl/dist"), { recursive: true });
      fs.writeFileSync(path.join(cwd, "node_modules/maplibre-gl/package.json"), JSON.stringify({ version: "1.2.3" }));
      for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) fs.writeFileSync(path.join(cwd, "node_modules/maplibre-gl/dist", f), "");
      const env = { ...process.env, VERCEL: "" }, run = (...a: string[]) => execFileSync(process.execPath, [path.resolve("scripts/build-data.ts"), ...a], { cwd, env });
      const names = () => list(path.join(cwd, "public/data")).map((f) => path.basename(f)).sort();
      run("--drafts"); expect(names()).toContain("sample.ics");
      run(); expect(names()).toEqual(["event-roads.json", "event-sites.json", "index.json", "soon.json"]);
    } finally { for (const f of list(cwd)) fs.unlinkSync(f); execFileSync(process.execPath, ["-e", "const fs=require('fs');const r=d=>{for(const x of fs.readdirSync(d))r(d+'/'+x);fs.rmdirSync(d)};r(process.argv[1])", cwd]); }
  });
});

it("合併檔和分開的月份檔列出一樣的封路；每一區都一樣", () => {
  const now = Date.parse("2027-01-02T12:00:00+08:00"), d = loadDataset("data", { drafts: false }), s = split(d, now), ids = (l: Closure[]) => [...new Set(activeBetween(l, now, "2027-07-02").map((a) => a.closure.id))].sort(); expect(s.index.soonFrom).toBe("2027-01");
  for (const r of REGION_NAMES) { const f = s.closures[r]; if (!f) continue; const apart = [...Object.entries(f.months).filter(([m]) => m >= "2027-01" && m <= "2027-07").flatMap(([, v]) => v), ...f.open], one = s.soon.filter((c) => c.city.some((x) => regionOf(x) === r) && inMonths(c, "2027-01", "2027-07")); expect(ids(one), r).toEqual(ids(apart)); }
  expect(new Set(s.soon.map((c) => c.id)).size).toBe(s.soon.length); expect(s.soon.some((c) => c.status === "cancelled")).toBe(false);
});
