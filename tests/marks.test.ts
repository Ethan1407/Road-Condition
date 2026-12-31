import { describe, expect, it } from "vitest";
import type { ActiveClosure, Style } from "../src/lib/closures.ts";
import { MARK_PX, MARK_ZOOMS, marks, metersPerPx, middle, realFrom } from "../src/lib/map-marks.ts";
import { closure } from "./helpers.ts";

type P = [number, number];
const X = 1 / 100_900, Y = 1 / 110_770, at = (x: number, y: number): P => [121.5 + x * X, 25 + y * Y];
const item = (id: string, lines: P[][], style: Style = "full"): ActiveClosure => { const c = { ...closure({ id }) }, seg = c.segments[0]!; return { closure: c, segments: lines.map((l, index) => ({ index, segment: { ...seg, geometry: { type: "LineString" as const, coordinates: l } }, windows: [], style, severity: "full" as const, bicycleAccess: "closed" as const })) }; };
const zooms = Array.from({ length: MARK_ZOOMS.max - MARK_ZOOMS.min + 1 }, (_, i) => i + MARK_ZOOMS.min);
describe("地圖上的短路段標記", () => {
  it("每個縮放層級只有標記或真實路線其中一種；換成路線時路線不會比標記短", () => {
    for (const len of [5, 60, 300, 2000, 30_000, 200_000]) {
      const i = item("a", [[at(0, 0), at(len, 0)]]), from = realFrom(i)[0]!, m = marks([i], null).map((f) => f.properties!.z as number);
      for (const z of zooms) { expect(m.includes(z), `${len} 公尺 z${z}`).toBe(z < from); if (z >= from && from) expect(len / metersPerPx(25, z)).toBeGreaterThanOrEqual(MARK_PX * 0.97); }
    }
  });
  it("標記在路段中間，順著道路方向", () => { const s = item("a", [[at(0, 0), at(100, 100)]]).segments[0]!, m = middle(s); expect(m.angle).toBe(-45); expect(Math.abs(m.at[0] - at(50, 50)[0])).toBeLessThan(1e-6); expect(middle(item("a", [[at(0, 0), at(0, 100)]]).segments[0]!).angle).toBe(90); });
  it("同一筆頭尾相接的短路段合成一條，不在線上疊標記；不同樣式不合併", () => {
    const chain = Array.from({ length: 10 }, (_, k): P[] => [at(k * 100, 0), at((k + 1) * 100, 0)]), whole = realFrom(item("a", [[at(0, 0), at(1000, 0)]]))[0]!;
    expect(realFrom(item("a", chain))).toEqual(chain.map(() => whole)); expect(realFrom(item("a", [chain[0]!, [at(5000, 0), at(5100, 0)]]))[0]).toBeGreaterThan(whole);
    const mixed = item("a", chain); mixed.segments[3]!.style = "partial"; expect(realFrom(mixed)[3]).toBeGreaterThan(whole);
  });
  it("同一處好幾筆只畫一個標記，記下全部編號；選到的排最前面", () => {
    const a = item("a", [[at(0, 0), at(50, 0)]], "partial"), b = item("b", [[at(0, 20), at(50, 20)]]), z8 = (sel: string | null) => marks([a, b], sel).filter((f) => f.properties!.z === 8).map((f) => f.properties!);
    expect(z8(null)).toMatchObject([{ n: 2, icon: "mark-full" }]); expect(String(z8(null)[0]!.ids).split(",").sort()).toEqual(["a", "b"]); expect(z8("a")).toMatchObject([{ icon: "mark-partial-on" }]);
  });
});
