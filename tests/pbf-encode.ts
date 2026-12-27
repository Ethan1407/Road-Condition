// 測試用：把節點、道路、關係寫成 .osm.pbf
import zlib from "node:zlib";
import type { OsmRelation, OsmWay } from "../scripts/osm-pbf.ts";
export type OsmNode = { id: number; lon: number; lat: number };
const varint = (n: number) => { const o: number[] = []; while (n >= 128) { o.push((n % 128) + 128); n = Math.floor(n / 128); } o.push(n); return o; }, zig = (n: number) => varint(n < 0 ? -n * 2 - 1 : n * 2);
const len = (f: number, b: Uint8Array) => Buffer.concat([Buffer.from([...varint(f * 8 + 2), ...varint(b.length)]), b]), int = (f: number, n: number) => Buffer.from([...varint(f * 8), ...varint(n)]);
const packed = (f: number, a: number[]) => len(f, Buffer.from(a.flatMap(varint))), delta = (f: number, a: number[]) => len(f, Buffer.from(a.flatMap((v, i) => zig(v - (a[i - 1] ?? 0)))));
const blob = (type: string, data: Buffer, how: "raw" | "zlib" | "zstd") => { const b = how === "raw" ? len(1, data) : Buffer.concat([int(2, data.length), len(how === "zlib" ? 3 : 7, how === "zlib" ? zlib.deflateSync(data) : zlib.zstdCompressSync(data))]), h = Buffer.concat([len(1, Buffer.from(type)), int(3, b.length)]), n = Buffer.alloc(4); n.writeUInt32BE(h.length); return Buffer.concat([n, h, b]); };
export function encodePbf(d: { nodes: OsmNode[]; ways: OsmWay[]; relations: OsmRelation[]; features?: string[] }, how: "raw" | "zlib" | "zstd" = "zlib", dense = true): Buffer {
  const out = [blob("OSMHeader", Buffer.concat((d.features ?? ["OsmSchema-V0.6", "DenseNodes"]).map((f) => len(4, Buffer.from(f)))), how)];
  const chunk = <T,>(a: T[], make: (x: T[], s: (v: string) => number) => Buffer) => { for (let i = 0; i < a.length; i += 8000) { const t = new Map([["", 0]]), g = make(a.slice(i, i + 8000), (v) => { if (!t.has(v)) t.set(v, t.size); return t.get(v)!; }); out.push(blob("OSMData", Buffer.concat([len(1, Buffer.concat([...t.keys()].map((v) => len(1, Buffer.from(v))))), len(2, g)]), how)); } };
  const e7 = (v: number) => Math.round(v * 1e7), tags = (t: Record<string, string>, s: (v: string) => number) => [packed(2, Object.keys(t).map(s)), packed(3, Object.values(t).map(s))];
  chunk(d.nodes, (n) => dense ? len(2, Buffer.concat([delta(1, n.map((x) => x.id)), delta(8, n.map((x) => e7(x.lat))), delta(9, n.map((x) => e7(x.lon)))])) : Buffer.concat(n.map((x) => len(1, Buffer.from([8, ...zig(x.id), 64, ...zig(e7(x.lat)), 72, ...zig(e7(x.lon))])))));
  chunk(d.ways, (w, s) => Buffer.concat(w.map((x) => len(3, Buffer.concat([int(1, x.id), ...tags(x.tags, s), delta(8, x.refs)])))));
  chunk(d.relations, (r, s) => Buffer.concat(r.map((x) => len(4, Buffer.concat([int(1, x.id), ...tags(x.tags, s), packed(8, x.members.map((m) => s(m.role))), delta(9, x.members.map((m) => m.id)), packed(10, x.members.map((m) => ["node", "way", "relation"].indexOf(m.type)))])))));
  return Buffer.concat(out);
}
