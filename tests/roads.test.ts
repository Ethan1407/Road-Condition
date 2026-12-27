import { describe, expect, it } from "vitest";
import { RoadNetwork, type Way } from "../src/lib/roads.ts";

// 一格約 100 公尺：東西向「甲路」、南北向「乙路」相交於 (0,0)；甲路北側 30 公尺有平行的自行車道
const X = 0.001, Y = 0.0009, p = (x: number, y: number): [number, number] => [+(121.5 + x * X).toFixed(7), +(25 + y * Y).toFixed(7)];
const ways: Way[] = [
  { id: 1, name: "甲路", cycle: false, line: [p(-5, 0), p(0, 0), p(5, 0)] }, { id: 2, name: "乙路", cycle: false, line: [p(0, -5), p(0, 0), p(0, 5)] },
  { id: 3, name: "河濱自行車道", cycle: true, line: [p(-5, 0.3), p(5, 0.3)] }, { id: 4, name: "孤立路", cycle: false, line: [p(20, 20), p(25, 20)] },
];
const net = new RoadNetwork(() => ways), near = (a: number[], b: number[]) => Math.hypot((a[0]! - b[0]!) * 100_000, (a[1]! - b[1]!) * 110_000) < 2;

describe("沿道路貼合", () => {
  it("點在路旁也貼到路上，起訖是點的投影，不是路口", () => { const r = net.snap(p(-3, 0.05), p(2, -0.05), "road"); expect(r.ok && near(r.line[0]!, p(-3, 0)) && near(r.line.at(-1)!, p(2, 0))).toBe(true); expect(r.ok && r.names).toEqual(["甲路"]); });
  it("會在路口轉彎", () => { const r = net.snap(p(-3, 0), p(0, 4), "road"); expect(r.ok && r.line.some((q) => near(q, p(0, 0)))).toBe(true); expect(r.ok && r.names).toEqual(["甲路", "乙路"]); });
  it("同一條邊上的兩點不會繞路，反方向也可以", () => { const r = net.snap(p(4, 0), p(1, 0), "road"); expect(r.ok && r.line).toHaveLength(2); });
  it("自行車道模式優先貼自行車道", () => { const a = net.snap(p(-3, 0.12), p(3, 0.12), "cycle"), b = net.snap(p(-3, 0.12), p(3, 0.12), "road"); expect(a.ok && a.names).toEqual(["河濱自行車道"]); expect(b.ok && b.names).toEqual(["甲路"]); });
  it("附近沒有路時不猜", () => { expect(net.snap(p(10, 10), p(0, 0), "road")).toMatchObject({ ok: false, reason: expect.stringContaining("附近沒有") }); });
  it("兩點不相通時不用直線代替", () => { expect(net.snap(p(0, 0), p(22, 20), "road")).toMatchObject({ ok: false, reason: expect.stringContaining("接不起來") }); });
  it("太遠時請使用者多點幾個點", () => { expect(net.snap(p(0, 0), [121.9, 25], "road")).toMatchObject({ ok: false, reason: expect.stringContaining("太遠") }); });
});
