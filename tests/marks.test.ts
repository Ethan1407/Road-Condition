import { describe, expect, it } from "vitest";
import { verdict, type Access, type ActiveClosure } from "../src/lib/closures.ts";
import { countyAt } from "../src/lib/county-at.ts";
import { COUNTIES, COUNTY_CODES, type CountyCode } from "../src/lib/counties.ts";
import { countyTags, TAG_H, tagWidth } from "../src/lib/county-tags.ts";
import { loadDataset } from "../src/lib/dataset.ts";
import labels from "../src/lib/map-labels.json" with { type: "json" };
import { LEVELS, LINE_PX, lines, metersPerPx, middle, pixel, realFrom, SHIFTS, SIGN_ZOOMS, signs, type SignProps } from "../src/lib/map-marks.ts";
import { RIDE, rideCss, rideOf, rideOfSegment, type Ride } from "../src/lib/ride.ts";
import type { Closure } from "../src/lib/schema.ts";
import { closure } from "./helpers.ts";
const NAMES = labels.names as unknown as [number, number, number, number][];

type P = [number, number];
const X = 1 / 100_900, Y = 1 / 110_770, at = (x: number, y: number): P => [121.5 + x * X, 25 + y * Y];
const item = (id: string, paths: P[][], access: Access | Access[] = "closed", o: Partial<Closure> = {}): ActiveClosure => { const c = { ...closure({ id, ...o }) }, seg = c.segments[0]!; return { closure: c, segments: paths.map((l, index) => ({ index, segment: { ...seg, geometry: { type: "LineString" as const, coordinates: l } }, windows: [], severity: "full" as const, bicycleAccess: Array.isArray(access) ? access[index]! : access })) }; };
const zooms = Array.from({ length: SIGN_ZOOMS.max - SIGN_ZOOMS.min + 1 }, (_, i) => i + SIGN_ZOOMS.min);
const props = (items: ActiveClosure[], z: number, names: number[][] = []) => signs(items, names).map((f) => f.properties as SignProps).filter((p) => p.z === z);
const all: ActiveClosure[] = loadDataset("data", { drafts: false }).closures.filter((c) => c.status !== "cancelled").map((c) => ({ closure: c, segments: c.segments.map((segment, index) => ({ index, segment, windows: [], severity: segment.severity ?? c.severity, bicycleAccess: segment.bicycleAccess ?? c.bicycleAccess })) }));

describe("能不能騎的顏色", () => {
  it("線依個別路段，路牌依整筆結論；一部分不能騎是黃色", () => {
    const mixed = item("a", [[at(0, 0), at(900, 0)], [at(5000, 0), at(5900, 0)]], ["closed", "unknown"]);
    expect(rideOf(mixed)).toBe("caution"); expect(verdict(mixed).text).toBe("部分路段不能騎"); expect(mixed.segments.map(rideOfSegment)).toEqual(["closed", "unknown"]); expect(lines([mixed]).map((f) => f.properties!.ride)).toEqual(["closed", "unknown"]);
    expect((["closed", "walk", "unknown", "open"] as const).map((a) => rideOf(item("a", [[at(0, 0), at(9, 0)]], a)))).toEqual(["closed", "caution", "unknown", "open"]);
  });
  it("管制程度不影響顏色：紗帽路只管一個方向，但不能騎就是紅色", () => { const s = all.find((i) => i.closure.title.startsWith("紗帽路"))!; expect(s.closure.severity).toBe("partial"); expect(rideOf(s)).toBe("closed"); expect(lines([s]).every((f) => f.properties!.ride === "closed")).toBe(true); });
  it("所有已核准的封路：路牌、線和清單文字都來自同一個結論", () => {
    const word: Record<Ride, RegExp> = { closed: /^不能騎$/, caution: /部分路段(不能騎|只能牽行)|^只能牽行$/, unknown: /公告沒寫|還沒公告|^看路況$/, open: /^可以騎$/ };
    for (const i of all) { const r = rideOf(i), v = verdict(i); expect(v.text, i.closure.id).toMatch(word[r]); for (const f of signs([i])) expect(f.properties!.ride).toBe(r); if (r === "closed") for (const f of lines([i])) expect(f.properties!.ride, i.closure.id).toBe("closed"); if (i.closure.status === "estimated") expect(v.text).not.toContain("公告沒寫"); }
  });
  const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
  it("線、路牌邊緣和符號與底圖的對比至少 3:1，文字至少 4.5:1", () => {
    for (const r of Object.keys(RIDE) as Ride[]) for (const [t, land, paper] of [["light", "#F2F3F0", "#FFFFFF"], ["dark", "#0C0C0C", "#12191E"]] as const) { const c = RIDE[r][t]; expect(ratio(c.line, land), `${r} ${t} 線`).toBeGreaterThanOrEqual(3); expect(Math.max(ratio(c.sign, land), ratio(c.edge, land)), `${r} ${t} 路牌`).toBeGreaterThanOrEqual(3); expect(ratio(c.symbol, c.sign), `${r} ${t} 符號`).toBeGreaterThanOrEqual(3); expect(ratio(c.ink, paper), `${r} ${t} 文字`).toBeGreaterThanOrEqual(4.5); }
    expect(rideCss()).toContain("--closed:#C62F2F");
  });
});
describe("路牌和線", () => {
  it("線在畫面上夠長才畫，不會畫出比真實更長的線", () => {
    for (const len of [5, 60, 300, 2000, 30_000, 200_000]) { const from = realFrom(item("a", [[at(0, 0), at(len, 0)]]))[0]!; if (from && from < SIGN_ZOOMS.max) expect(len / metersPerPx(25, from), `${len} 公尺`).toBeGreaterThanOrEqual((from >= LEVELS.street ? LINE_PX.street : LINE_PX.city) * 0.97); }
    for (const f of lines(all)) expect(Object.keys(f.properties!).sort()).toEqual(["area", "dash", "from", "ids", "line", "live", "ride"]); // 沒有旋轉角度，也沒有另外做的短線
    for (const f of lines(all)) { const i = all.find((x) => x.closure.id === f.properties!.ids)!; expect(i.segments.some((s) => s.segment.geometry === f.geometry)).toBe(true); }
  });
  it("頭尾相接的短路段合成一條；顏色不同的不合併", () => {
    const chain = Array.from({ length: 10 }, (_, k): P[] => [at(k * 100, 0), at((k + 1) * 100, 0)]), whole = realFrom(item("a", [[at(0, 0), at(1000, 0)]]))[0]!;
    expect(realFrom(item("a", chain))).toEqual(chain.map(() => whole)); expect(realFrom(item("a", chain, chain.map((_, i) => (i === 3 ? "open" : "closed"))))[3]).toBeGreaterThan(whole);
  });
  it("路牌尖角在路段中點；相連的只放一個，相隔很遠的各放一個", () => {
    const m = middle(item("a", [[at(0, 0), at(100, 100)]]).segments[0]!); expect(Math.abs(m[0] - at(50, 50)[0])).toBeLessThan(1e-6);
    expect(props([item("a", [[at(0, 0), at(3000, 0)], [at(3000, 0), at(6000, 0)]])], 15)).toHaveLength(1); const far = [item("a", [[at(0, 0), at(300, 0)], [at(20_000, 0), at(20_300, 0)]])]; expect(props(far, 13)).toHaveLength(2); expect(props(far, 8)).toHaveLength(1);
  });
  it("同一處好幾筆只放一個，顏色取最嚴重的，記下全部編號", () => {
    const a = item("a", [[at(0, 0), at(50, 0)]], "unknown"), b = item("b", [[at(0, 20), at(50, 20)]]), c = item("c", [[at(10, 10), at(40, 10)]], "open"); const [p, ...rest] = props([a, b, c], 10); expect(rest).toEqual([]); expect(p).toMatchObject({ n: 3, ride: "closed", hollow: false }); expect(p!.ids.split(",").sort()).toEqual(["a", "b", "c"]);
  });
  it("推測和未確認的是空心路牌、虛線；可以騎的畫出線以後就不放標記", () => {
    const look = (o: Partial<Closure>) => { const i = [item("a", [[at(0, 0), at(900, 0)]], "closed", o)]; return [props(i, 12)[0]!.hollow, lines(i)[0]!.properties!.dash]; };
    expect([look({}), look({ status: "estimated", basis: "route" }), look({ verification: "unverified" })]).toEqual([[false, false], [true, true], [true, true]]);
    const open = item("a", [[at(0, 0), at(2000, 0)]], "open"), from = realFrom(open)[0]!; for (const z of zooms) expect(props([open], z).length, String(z)).toBe(z < from ? 1 : 0);
  });
  it("每一筆封路在每個縮放層級都找得到，同一層不會漏", () => {
    for (const z of zooms) { const seen = new Set(props(all, z).flatMap((p) => p.ids.split(","))); for (const f of lines(all)) if (Number(f.properties!.from) <= z) seen.add(String(f.properties!.ids)); expect(all.filter((i) => !seen.has(i.closure.id)).map((i) => i.closure.id), `z${z}`).toEqual([]); }
  });
  it("蓋到縣市和行政區名稱時先移動路牌，尖角仍指著同一點", () => {
    const i = [item("a", [[at(0, 0), at(50, 0)]])], name = [...at(0, 600), 3, 0]; expect(props(i, 11)[0]!.shift).toBe(0); const moved = signs(i, [name]).find((f) => f.properties!.z === 11)!; expect(moved.properties!.shift).toBeGreaterThan(0); expect(moved.geometry).toEqual(signs(i).find((f) => f.properties!.z === 11)!.geometry);
    // 真實資料：z10 時路牌蓋到的城市名稱面積要比不移動時少
    const size = (useShift: boolean) => signs(all, NAMES).filter((f) => f.properties!.z === 10).reduce((n, f) => { const p = f.properties as SignProps, [dx, up] = useShift ? SHIFTS[p.shift]! : SHIFTS[0], [x, y] = pixel((f.geometry as unknown as { coordinates: P }).coordinates, 10); return n + NAMES.filter((l) => l[3] === 0).reduce((k, l) => { const [lx, ly] = pixel(l, 10), w = Math.min(x + (dx + 15) * 0.75, lx + 26) - Math.max(x + (dx - 15) * 0.75, lx - 26), h = Math.min(y - (4 + up) * 0.75, ly) - Math.max(y - (30 + up) * 0.75, ly - 22); return k + Math.max(0, w) * Math.max(0, h); }, 0); }, 0);
    expect(size(true)).toBeLessThan(size(false) * 0.5 + 1);
  });
});
describe("縣市標籤", () => {
  const overlap = (z: number, items = all) => { const t = countyTags(items, z).map((x) => { const [a, b] = pixel(x.at, z), w = tagWidth(x.name, x.n) / 2; return [a - w, b - TAG_H / 2, a + w, b + TAG_H / 2] as const; }); return t.flatMap((a, i) => t.slice(i + 1).filter((b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])).length; };
  it("不互相重疊，標籤在縣市裡面，每一筆都算到", () => {
    const wide = COUNTY_CODES.flatMap((c, i) => Array.from({ length: (i % 12) + 1 }, (_, k) => item(`${c}-${k}`, [[at(0, 0), at(9, 0)]], "closed", { city: [c] })));
    for (const z of [5.75, 6, 6.5, 7, 7.5, 7.75]) for (const items of [all, wide]) {
      expect(overlap(z, items), `z${z}`).toBe(0); const tags = countyTags(items, z);
      for (const t of tags) expect(t.codes, t.name).toContain(countyAt(t.at, 1500)); expect(tags.flatMap((t) => t.codes).sort()).toEqual([...new Set(items.flatMap((i) => i.closure.city))].sort());
    }
  });
  it("跨縣市的封路合併後只算一筆", () => {
    const north: CountyCode[] = ["taipei", "new_taipei", "keelung", "taoyuan", "hsinchu_city", "hsinchu"], items = [item("x", [[at(0, 0), at(9, 0)]], "unknown", { city: north }), item("y", [[at(0, 0), at(9, 0)]], "closed", { city: ["taipei"] })];
    const big = countyTags(items, 7.75).filter((t) => t.codes.length === 1); expect(big.find((t) => t.key === "taipei")).toMatchObject({ n: 2, ride: "closed", name: "臺北" }); expect(big.find((t) => t.key === "new_taipei")).toMatchObject({ n: 1, ride: "unknown" });
    const [only, ...rest] = countyTags(items, 4.5); expect(rest).toEqual([]); expect(only).toMatchObject({ name: "北部", n: 2, ride: "closed" });
  });
  it("市和縣同名的寫全名；沒有封路的不顯示", () => { const t = countyTags([item("x", [[at(0, 0), at(9, 0)]], "closed", { city: ["hsinchu"] })], 7); expect(t.map((x) => x.name)).toEqual([COUNTIES.hsinchu]); });
});
