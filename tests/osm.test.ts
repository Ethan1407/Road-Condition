import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { importOsm, roadRow, tile } from "../scripts/osm-import.ts";
import { readPbf, type OsmRelation, type OsmWay } from "../scripts/osm-pbf.ts";
import { encodePbf, type OsmNode } from "./pbf-encode.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osm-")), file = path.join(dir, "t.osm.pbf");
afterAll(() => { if (fs.existsSync(file)) fs.unlinkSync(file); fs.rmdirSync(dir); });
const put = (b: Uint8Array) => { fs.writeFileSync(file, b); return file; };
const B = 12_900_000_000; // 真實的節點編號已超過 32 位元
const nodes: OsmNode[] = [[121, 25], [121.1, 25], [121.1, 25.1], [121, 25.1], [121.2, 25], [121.2, 25.1], [121.3, 25], [121.3, 25.1], [121.04, 25.04], [121.06, 25.04], [121.06, 25.06], [121.04, 25.06], [120.2, 23]].map(([lon, lat], i) => ({ id: B + i, lon: lon!, lat: lat! }));
const w = (id: number, refs: number[], tags: Record<string, string> = {}): OsmWay => ({ id, tags, refs: refs.map((r) => B + r) });
const ways = [w(1, [1, 0, 3, 2]), w(2, [1, 2]), w(3, [1, 4, 5, 2]), w(4, [4, 5]), w(5, [4, 6, 7, 5]), w(6, [8, 9, 10, 11, 8]), w(10, [0, 2], { highway: "primary", name: "中山路" }), w(11, [12, 12], { highway: "primary" }), w(12, [4, 5], { highway: "cycleway" })];
const rel = (id: number, name: string, m: [number, string][]): OsmRelation => ({ id, tags: { boundary: "administrative", admin_level: "4", name }, members: [...m.map(([x, role]) => ({ type: "way" as const, id: x, role })), { type: "node", id: B, role: "label" }] });
// 三個相鄰的方塊；第一個中間有洞，像新北包住臺北
const relations = [rel(1, "新北市", [[1, "outer"], [2, "outer"], [6, "inner"]]), rel(2, "台北市", [[2, "outer"], [3, "outer"], [4, ""]].slice(0, 2) as [number, string][]), rel(3, "桃園市", [[4, ""], [5, "outer"]])];

describe("讀取 .osm.pbf", () => {
  for (const how of ["raw", "zlib", "zstd"] as const) for (const dense of [true, false]) it(`內容原樣讀回：${how}${dense ? "" : "，單獨節點"}`, () => {
    const got = { nodes: [] as OsmNode[], ways: [] as OsmWay[], relations: [] as OsmRelation[] };
    readPbf(put(encodePbf({ nodes, ways, relations }, how, dense)), { node: (id, lon, lat) => got.nodes.push({ id, lon, lat }), way: (x) => got.ways.push(x), relation: (x) => got.relations.push(x) });
    expect(got).toEqual({ nodes, ways, relations });
  });
  it("沒下載完、不是 PBF、需要不支援的功能，都說得出原因", () => {
    const b = encodePbf({ nodes, ways, relations });
    expect(() => readPbf(put(b.subarray(0, b.length - 20)), {})).toThrow("不完整");
    expect(() => readPbf(put(Buffer.from("<html>404</html>")), {})).toThrow("不是 .osm.pbf");
    expect(() => readPbf(put(encodePbf({ nodes, ways, relations, features: ["HistoricalInformation"] })), {})).toThrow("HistoricalInformation");
  });
});
describe("匯入道路", () => {
  it("取出全台的道路，三市以外也留著", () => {
    const { rows } = importOsm(put(encodePbf({ nodes, ways: [...ways, w(20, [0, 12], { highway: "secondary", name: "台18線" })], relations })));
    expect(rows.map((r) => [r[0], r[1], r[2]])).toEqual([[10, "中山路", 0], [11, "", 0], [12, "", 1], [20, "台18線", 0]]); expect(rows[0]![3]).toEqual([[121, 25], [121.1, 25.1]]);
  });
  it("不收汽車專用道路、步道和施工中的路", () => {
    const l: [number, number][] = [[121, 25], [121.1, 25]], r = (t: Record<string, string>) => roadRow(1, t, l);
    for (const t of [{ highway: "motorway" } as Record<string, string>, { highway: "trunk", motorroad: "yes" }, { highway: "footway" }, { highway: "path", bicycle: "no" }, { highway: "construction" }]) expect(r(t)).toBeNull();
    expect(r({ highway: "footway", bicycle: "yes" })![2]).toBe(1); expect(r({ highway: "trunk", ref: "台2" })).toEqual([1, "台2", 0, l]);
  });
  it("分格後跨格的路每一格都找得到", () => {
    const far = roadRow(99, { highway: "primary" }, [[120.2, 23], [120.25, 23]])!, t = tile([far]); expect([...t.values()].every((l) => l[0]![0] === 99)).toBe(true); expect(t.size).toBeGreaterThan(1);
  });
});
