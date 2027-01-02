import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { along, checkRoute, compareStarts, findContacts, groupEncounters, prepare, rankCells, type CheckOptions } from "../src/lib/check.ts";
import { parseGpx } from "../src/lib/gpx.ts";
import type { Closure, Segment } from "../src/lib/schema.ts";
import { ms } from "../src/lib/time.ts";
import { closure } from "./helpers.ts";

type P = [number, number];
/** 以 (121.5, 25) 為原點的公尺座標 */
const at = ([x, y]: P): P => [121.5 + x / (111_320 * Math.cos((25 * Math.PI) / 180)), 25 + y / 110_770];
const seg = (coords: P[], o: Partial<Segment> = {}): Segment => ({ name: "測試路", geometry: { type: "LineString", coordinates: coords.map(at) }, extent: "exact", level: "ground", direction: "both", ...o });
const W = (start: string, end: string) => [{ start: `${start}:00+08:00`, end: `${end}:00+08:00` }];
/** 預設：東西向 1 公里，1/10 整天封閉，自行車確定不能過 */
const road = (o: Partial<Closure> = {}, s: Partial<Segment> = {}) => closure({ bicycleAccess: "closed", windows: W("2027-01-10T00:00", "2027-01-11T00:00"), segments: [seg([[0, 0], [1000, 0]], s)], ...o });
const opt = (o: Partial<CheckOptions> & { at?: string } = {}): CheckOptions => ({ start: ms(`${o.at ?? "2027-01-10T07:00"}:00+08:00`), speedKmh: 20, ...o });
const run = (route: P[] | P[][], c: Closure | Closure[], o = opt()) => checkRoute(prepare((Array.isArray(route[0]![0]) ? route as P[][] : [route as P[]]).map((p) => p.map(at))), [c].flat(), o);

describe("位置", () => {
  it("沿著封路騎", () => {
    const [e, ...rest] = run([[-500, 0], [1500, 0]], road());
    expect(rest).toEqual([]); expect(e).toMatchObject({ kind: "along", result: "hit", reasons: [] });
    expect(e!.fromM).toBeGreaterThan(470); expect(e!.fromM).toBeLessThan(510); expect(e!.toM).toBeGreaterThan(1490); expect(e!.toM).toBeLessThan(1530);
  });
  it("橫越封路仍要提醒，但分開標示", () => { expect(run([[500, -500], [500, 500]], road())).toMatchObject([{ kind: "crossing", result: "hit" }]); });
  it("斜 30 度穿過算橫越", () => { expect(run([[500 - 433, -250], [500 + 433, 250]], road())).toMatchObject([{ kind: "crossing" }]); });
  it("平行但不同路：30 公尺外不算", () => { expect(run([[-500, 30], [1500, 30]], road())).toEqual([]); });
  it("平行且只隔 14 公尺：無法分辨，請確認", () => { const r = run([[-500, 14], [1500, 14]], road()); expect(r).toMatchObject([{ kind: "parallel", result: "confirm" }]); expect(r[0]!.reasons.join()).toContain("旁邊"); });
  it("GPS 左右飄 8 公尺仍算沿著騎，而且只算一次", () => { const p: P[] = []; for (let x = -200; x <= 1200; x += 25) p.push([x, x / 25 % 2 ? 8 : -8]); const r = run(p, road()); expect(r).toHaveLength(1); expect(r[0]!.kind).not.toBe("crossing"); });
  it("封路比 50 公尺短，走完整段也算沿著騎", () => { expect(run([[-500, 0], [500, 0]], road({ segments: [seg([[0, 0], [35, 0]])] }))).toMatchObject([{ kind: "along" }]); });
  it("沿著橋騎算遇到；從橋下或橋上穿過則請確認", () => {
    expect(run([[-500, 0], [1500, 0]], road({}, { level: "bridge" }))).toMatchObject([{ kind: "along", result: "hit" }]);
    const r = run([[500, -500], [500, 500]], road({}, { level: "bridge" })); expect(r).toMatchObject([{ kind: "crossing", result: "confirm" }]); expect(r[0]!.reasons.join()).toContain("橋");
  });
  it("高架下方的平行道路無法判斷，請確認", () => { expect(run([[-500, 0], [1500, 0]], road({}, { level: "elevated" }))).toMatchObject([{ kind: "along", result: "confirm" }]); });
  it("高低層不明，請確認", () => { expect(run([[-500, 0], [1500, 0]], road({}, { level: "unknown" }))).toMatchObject([{ result: "confirm" }]); });
  it("從河濱車道上方穿過，請確認", () => { expect(run([[500, -500], [500, 500]], road({}, { level: "riverside" }))).toMatchObject([{ kind: "crossing", result: "confirm" }]); });
  it("折返：去程和回程分開判斷", () => {
    const r = run([[-500, 0], [500, 0], [-500, 0]], road()); expect(r).toHaveLength(2);
    expect(r[0]!.toM).toBeLessThanOrEqual(r[1]!.fromM + 1); expect(r[1]!.passFrom).toBeGreaterThan(r[0]!.passFrom);
  });
  it("繞圈三次就有三次", () => { const lap: P[] = [[-100, 0], [1100, 0], [1100, 400], [-100, 400]]; expect(run([...lap, ...lap, ...lap], road()).filter((e) => e.kind === "along")).toHaveLength(3); });
  it("多個 segment 之間不連線", () => { expect(run([[[500, -600], [500, -300]], [[500, 300], [500, 600]]], road())).toEqual([]); });
  it("管制區：進入才算，每次進出分開", () => {
    const area = road({ segments: [{ ...seg([[0, 0], [1, 1]]), geometry: { type: "Polygon", coordinates: [([[0, 0], [400, 0], [400, 400], [0, 400], [0, 0]] as P[]).map(at)] } }] });
    expect(run([[-300, 200], [700, 200]], area)).toMatchObject([{ kind: "area", result: "hit" }]);
    expect(run([[-300, 200], [700, 200], [700, 300], [-300, 300]], area)).toHaveLength(2);
    expect(run([[-300, 600], [700, 600]], area)).toEqual([]);
    expect(run([[-300, 410], [700, 410]], area)).toMatchObject([{ result: "confirm" }]);
  });
  it("單向封閉：反方向不算，同方向才算", () => {
    const one = road({ severity: "partial" }, { direction: "forward" });
    expect(run([[-500, 0], [1500, 0]], one)).toMatchObject([{ kind: "along", result: "hit" }]); expect(run([[1500, 0], [-500, 0]], one)).toEqual([]);
    expect(run([[1500, 0], [-500, 0]], road({ severity: "partial" }, { direction: "backward" }))).toHaveLength(1);
  });
  it("離封路很遠就沒有結果", () => { expect(run([[0, 5000], [1000, 5000]], road())).toEqual([]); });
});

describe("時間", () => {
  const from = (a: string, b: string, o: Partial<Closure> = {}) => road({ windows: W(a, b), ...o });
  const line: P[] = [[-500, 0], [1500, 0]];
  it("時間錯開", () => { expect(run(line, from("2027-01-10T12:00", "2027-01-10T14:00"))).toMatchObject([{ result: "clear" }]); });
  it("時間很接近，請確認", () => { const r = run(line, from("2027-01-10T07:15", "2027-01-10T09:00")); expect(r).toMatchObject([{ result: "confirm" }]); expect(r[0]!.reasons.join()).toContain("接近"); });
  it("騎越久緩衝越大：5 小時後的緩衝是 1 小時", () => {
    const far: P[] = [[-100_000, 0], [0, 0], [1000, 0]], c = (s: string, e: string) => from(`2027-01-10T${s}`, `2027-01-10T${e}`);
    expect(run(far, c("12:50", "14:00"))[0]!.result).toBe("confirm"); expect(run(far, c("13:10", "14:00"))[0]!.result).toBe("clear");
  });
  it("跨夜：23:50 出發，隔天才開始的封路", () => { expect(run([[-6000, 0], [1500, 0]], from("2027-01-11T00:05", "2027-01-11T03:00"), opt({ at: "2027-01-10T23:50" }))).toMatchObject([{ result: "hit" }]); });
  it("跨夜的封路，凌晨出發也算", () => { expect(run(line, from("2027-01-09T22:00", "2027-01-10T03:00"), opt({ at: "2027-01-10T01:00" }))).toMatchObject([{ result: "hit" }]); });
  it("其他日子的封路不列出", () => { expect(run(line, from("2027-01-12T00:00", "2027-01-13T00:00"))).toEqual([]); });
  it("每日管制（含沒有結束日）", () => {
    const d = road({ windows: [], daily: { from: "2026-11-09", until: null, closed: [{ start: "00:00", end: "08:00" }, { start: "08:30", end: "24:00" }] } });
    expect(run(line, d)).toMatchObject([{ result: "hit" }]); expect(run(line, d, opt({ at: "2026-11-01T07:00" }))).toEqual([]);
    expect(run([[-6000, 0], [1500, 0]], d, opt({ at: "2027-01-10T23:50" }))).toMatchObject([{ result: "hit" }]);
  });
  it("路段有自己的時段時，用路段的", () => { expect(run(line, road({}, { windows: W("2027-01-10T18:00", "2027-01-10T19:00") }))).toMatchObject([{ result: "clear" }]); });
});

describe("把握程度", () => {
  const line: P[] = [[-500, 0], [1500, 0]];
  it.each([
    ["自行車能否通行不明", road({ bicycleAccess: "unknown" }), "自行車"], ["推測路線", road({ status: "estimated", basis: "route" }), "推測"], ["主辦單位公布", road({ status: "estimated", basis: "organizer" }), "主辦單位"],
    ["尚未審核", road({ verification: "unverified" }), "審核"], ["部分管制又不知方向", road({ severity: "partial" }, { direction: "unknown" }), "方向"], ["公告說自行車可通行", road({ bicycleAccess: "open" }), "可以通行"],
  ])("%s → 請確認", (_, c, word) => { const r = run(line, c); expect(r).toMatchObject([{ result: "confirm" }]); expect(r[0]!.reasons.join()).toContain(word); });
  it("時間錯開時不列成請確認", () => { expect(run(line, road({ bicycleAccess: "unknown", windows: W("2027-01-10T15:00", "2027-01-10T16:00") }))).toMatchObject([{ result: "clear" }]); });
  it("取消和被取代的公告不列出", () => { expect(run(line, [road({ status: "cancelled" })])).toEqual([]); expect(run(line, [road({ id: "test-old" }), road({ id: "test-new", supersedes: ["test-old"] })])).toHaveLength(1); });
  it("依里程排序", () => { const r = run([[-500, 0], [5000, 0]], [road({ id: "test-b", segments: [seg([[3000, 0], [4000, 0]])] }), road()]); expect(r.map((e) => e.closureId)).toEqual(["test-c", "test-b"]); });
});

describe("資料範圍", () => {
  // 0 到 2500 公尺是臺北，2500 到 5000 是新北，其他地方是海上
  const [x0] = at([0, 0]), [x1] = at([2500, 0]), [x2] = at([5000, 0]), [, y0] = at([0, -1000]), [, y1] = at([0, 1000]);
  const code = (p: [number, number]) => (p[1] < y0 || p[1] > y1 || p[0] < x0 || p[0] > x2 ? null : p[0] < x1 ? "taipei" as const : "new_taipei" as const);
  const all = (p: P[]) => along(prepare([p.map(at)]), code), u = (p: P[]) => all(p).outside;
  it("列出經過的縣市和公里數", () => { const c = all([[100, 0], [4900, 0]]).counties; expect(c.map((x) => x.code)).toEqual(["taipei", "new_taipei"]); for (const x of c) expect(Math.abs(x.meters - 2400)).toBeLessThan(150); });
  it("全在範圍內", () => { expect(u([[100, 0], [4900, 0]])).toEqual([]); });
  it("列出超出的里程", () => { const [s] = u([[-3000, 0], [3000, 0]]); expect(s!.fromM).toBe(0); expect(Math.abs(s!.toM - 3000)).toBeLessThan(150); });
  it("整條都在外面", () => { expect(u([[-9000, 0], [-3000, 0]])).toHaveLength(1); });
  it("壓在邊界上短暫超出不列", () => { expect(u([[1000, 0], [1000, 1100], [1200, 1100], [1200, 0]])).toEqual([]); });
});

describe("分組", () => {
  const two = road({ segments: [seg([[0, 0], [1000, 0]], { name: "甲" }), seg([[1200, 0], [2000, 0]], { name: "乙" })] });
  it("連續經過同一筆封路合成一組，保留各路段", () => { const g = groupEncounters(run([[-500, 0], [2500, 0]], two)); expect(g).toHaveLength(1); expect(g[0]!.items.map((e) => e.segmentIndex)).toEqual([0, 1]); });
  it("相隔很遠再回來是另一組", () => { expect(groupEncounters(run([[-500, 0], [2500, 0], [2500, 3000], [-500, 3000], [-500, 0], [1500, 0]], two))).toHaveLength(2); });
  it("只從旁邊擦過、沒有其他經過時仍要列出", () => { expect(groupEncounters(run([[500, -500], [500, -12]], road()))).toMatchObject([{ result: "confirm", items: [{ kind: "near" }] }]); });
});

it("真實河濱路線（測試用 GPX）：去回各一組，GPS 飄移後結論相同", () => {
  const c = JSON.parse(fs.readFileSync("data/closures/2027/2027-01-23-good-morning-taipei.json", "utf8")) as Closure;
  const go = (f: string) => groupEncounters(checkRoute(prepare(parseGpx(fs.readFileSync(`tests/fixtures/${f}.gpx`)).pieces), [c], opt({ at: "2027-01-23T06:00", speedKmh: 22 })));
  const clean = go("test-riverside"), drift = go("test-riverside-drift"), names = (g: typeof clean) => g.map((x) => [...new Set(x.items.map((e) => c.segments[e.segmentIndex]!.name))]);
  expect(clean).toHaveLength(2); expect(names(drift)).toEqual(names(clean)); expect(names(clean)[0]).toEqual(["大佳河濱園區道路及自行車道", "迎風河濱公園防汛道路", "迎風河濱公園自行車道", "觀山河濱公園自行車道", "成美左岸河濱自行車道", "南湖左岸河濱自行車道"]);
});

it("300 公里、100 筆封路在桌機 0.5 秒內（手機約慢 4 倍）", () => {
  const p: P[] = []; for (let i = 0; i <= 30_000; i++) p.push([(i % 2000) * 10, Math.floor(i / 2000) * 200 + Math.sin(i / 5) * 5]);
  const cs = Array.from({ length: 100 }, (_, i) => road({ id: `test-${i}`, segments: [seg(Array.from({ length: 100 }, (_, k): P => [k * 100, (i % 15) * 200 + i]))] }));
  const t = performance.now(), r = run(p, cs), took = performance.now() - t; expect(r.length).toBeGreaterThan(15); expect(took).toBeLessThan(500);
});

describe("比較出發時間", () => {
  const closures = [...fs.readdirSync("data/closures/2026"), ...fs.readdirSync("data/closures/2027")].map((f) => JSON.parse(fs.readFileSync(`data/closures/${f.slice(0, 4)}/${f}`, "utf8")) as Closure), read = (n: string) => prepare(parseGpx(fs.readFileSync(`tests/fixtures/${n}.gpx`)).pieces);
  // 按日期拆開，電腦忙的時候單項才不會超過時限；每一項都先算完整四天，再逐一核對其中一天
  const DAYS = ["2027-01-10", "2027-01-23", "2026-12-01", "2026-12-31"];
  it.each(["test-riverside", "test-yuanshan"].flatMap((n) => DAYS.map((d, i) => [n, d, i] as const)))("%s %s：每一格和逐一檢查完全相同", (n, _d, day) => {
    const t = read(n), starts = DAYS.flatMap((d) => Array.from({ length: 13 }, (_, i) => ms(`${d}T05:00:00+08:00`) + i * 1_800_000));
    const cells = compareStarts(t, findContacts(t, closures), starts, 20); expect(cells.map((c) => c.start)).toEqual(starts); expect(cells.some((c) => c.hit + c.confirm > 0)).toBe(true);
    for (const c of cells.slice(day * 13, day * 13 + 13)) { const g = groupEncounters(checkRoute(t, closures, { start: c.start, speedKmh: 20 })); expect([c.hit, c.confirm]).toEqual([g.filter((x) => x.result === "hit").length, g.filter((x) => x.result === "confirm").length]); }
  });
  it("排序：先少會遇到，再少請確認，再短，最後早出發", () => {
    const c = (start: number, hit: number, confirm: number, meters: number) => ({ start, hit, confirm, meters });
    expect(rankCells([c(1, 1, 0, 0), c(2, 0, 2, 10), c(3, 0, 1, 500), c(4, 0, 1, 90), c(5, 0, 1, 90)]).map((x) => x.start)).toEqual([4, 5, 3, 2, 1]);
  });
});
