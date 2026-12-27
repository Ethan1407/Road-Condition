// 讀 OpenStreetMap 的 .osm.pbf。只解讀需要的欄位：節點座標、道路、關係。
import fs from "node:fs";
import zlib from "node:zlib";

export type OsmWay = { id: number; tags: Record<string, string>; refs: number[] };
export type OsmRelation = { id: number; tags: Record<string, string>; members: { type: "node" | "way" | "relation"; id: number; role: string }[] };
export type Handlers = { node?: (id: number, lon: number, lat: number) => void; way?: (w: OsmWay) => void; relation?: (r: OsmRelation) => void };
export class PbfError extends Error {}
const BROKEN = "檔案不完整，可能還沒下載完，請重新下載";

class Reader {
  private b: Uint8Array; pos: number; end: number;
  constructor(b: Uint8Array, pos = 0, end = b.length) { this.b = b; this.pos = pos; this.end = end; }
  /** 編號超過 32 位元，所以用乘法而不是位移 */
  varint(): number {
    const b = this.b; let c = b[this.pos++]!, v = c & 127; if (c < 128) return v;
    for (let mul = 128, n = 1; ; mul *= 128, n++) { if (this.pos >= this.end || n > 9) throw new PbfError(BROKEN); c = b[this.pos++]!; v += (c & 127) * mul; if (c < 128) return v; }
  }
  signed(): number { const n = this.varint(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  int64(): number { let v = 0n, s = 0n; for (;;) { const c = this.b[this.pos++]!; v |= BigInt(c & 127) << s; s += 7n; if (c < 128) return Number(BigInt.asIntN(64, v)); } }
  sub(): Reader { const n = this.varint(), at = this.pos; this.pos += n; if (this.pos > this.end) throw new PbfError(BROKEN); return new Reader(this.b, at, this.pos); }
  bytes(): Uint8Array { const r = this.sub(); return this.b.subarray(r.pos, r.end); }
  /** 逐一讀出欄位；each 沒有讀的欄位會跳過 */
  fields(each: (field: number) => boolean | void) {
    while (this.pos < this.end) {
      const key = this.varint(); if (each(key >>> 3)) continue;
      const wire = key & 7; if (wire === 0) this.varint(); else if (wire === 2) this.sub(); else if (wire === 1) this.pos += 8; else if (wire === 5) this.pos += 4; else throw new PbfError(BROKEN);
    }
  }
  list(): number[] { const r = this.sub(), out: number[] = []; while (r.pos < r.end) out.push(r.varint()); return out; }
  deltas(): number[] { const r = this.sub(), out: number[] = []; let v = 0; while (r.pos < r.end) out.push((v += r.signed())); return out; }
}

const text = new TextDecoder();
export function readPbf(file: string, on: Handlers) {
  const fd = fs.openSync(file, "r"), size = fs.fstatSync(fd).size; let at = 0;
  const take = (n: number) => { if (at + n > size) throw new PbfError(BROKEN); const b = Buffer.allocUnsafe(n); fs.readSync(fd, b, 0, n, at); at += n; return b; };
  try {
    for (let first = true; at < size; first = false) {
      const head = take(4).readUInt32BE(); if (head > 65_536) throw new PbfError(first ? "這不是 .osm.pbf 檔" : BROKEN);
      let type = "", length = 0; const h = new Reader(take(head));
      h.fields((f) => { if (f === 1) type = text.decode(h.bytes()); else if (f === 3) length = h.varint(); else return; return true; });
      if (first && type !== "OSMHeader") throw new PbfError("這不是 .osm.pbf 檔");
      if (length > 33_554_432) throw new PbfError(BROKEN);
      const data = unpack(take(length));
      if (type === "OSMHeader") checkHeader(data); else if (type === "OSMData") block(data, on);
    }
  } finally { fs.closeSync(fd); }
}
function unpack(b: Uint8Array): Uint8Array {
  let out: Uint8Array | undefined; const r = new Reader(b), o = { maxOutputLength: 33_554_432 };
  try { r.fields((f) => { if (f === 1) out = r.bytes(); else if (f === 3) out = zlib.inflateSync(r.bytes(), o); else if (f === 7) out = zlib.zstdDecompressSync(r.bytes(), o); else return; return true; }); } catch { throw new PbfError(BROKEN); }
  if (!out) throw new PbfError("不支援這個檔案的壓縮方式");
  return out;
}
function checkHeader(b: Uint8Array) {
  const r = new Reader(b); r.fields((f) => { if (f !== 4) return; const need = text.decode(r.bytes()); if (need !== "OsmSchema-V0.6" && need !== "DenseNodes") throw new PbfError(`不支援這個檔案需要的功能：${need}`); return true; });
}
function block(b: Uint8Array, on: Handlers) {
  const strings: string[] = [], groups: Reader[] = []; let gran = 100, lat0 = 0, lon0 = 0; const r = new Reader(b);
  r.fields((f) => {
    if (f === 1) { const s = r.sub(); s.fields((g) => { if (g !== 1) return; strings.push(text.decode(s.bytes())); return true; }); }
    else if (f === 2) groups.push(r.sub()); else if (f === 17) gran = r.varint(); else if (f === 19) lat0 = r.int64(); else if (f === 20) lon0 = r.int64(); else return;
    return true;
  });
  const deg = (v: number, o: number) => Math.round((v * gran + o) / 100) / 1e7, tagsOf = (k: number[], v: number[]) => Object.fromEntries(k.map((x, i) => [strings[x]!, strings[v[i]!]!]));
  for (const g of groups) g.fields((f) => {
    if (f === 1 && on.node) { const n = g.sub(); let id = 0, lat = 0, lon = 0; n.fields((k) => { if (k === 1) id = n.signed(); else if (k === 8) lat = n.signed(); else if (k === 9) lon = n.signed(); else return; return true; }); on.node(id, deg(lon, lon0), deg(lat, lat0)); return true; }
    if (f === 2 && on.node) {
      const n = g.sub(); let ids: Reader | undefined, lats: Reader | undefined, lons: Reader | undefined;
      n.fields((k) => { if (k === 1) ids = n.sub(); else if (k === 8) lats = n.sub(); else if (k === 9) lons = n.sub(); else return; return true; });
      if (ids && lats && lons) for (let id = 0, lat = 0, lon = 0; ids.pos < ids.end;) { id += ids.signed(); lat += lats.signed(); lon += lons.signed(); on.node(id, deg(lon, lon0), deg(lat, lat0)); }
      return true;
    }
    if ((f === 3 && on.way) || (f === 4 && on.relation)) {
      const n = g.sub(); let id = 0, keys: number[] = [], vals: number[] = [], refs: number[] = [], roles: number[] = [], types: number[] = [];
      n.fields((k) => { if (k === 1) id = n.varint(); else if (k === 2) keys = n.list(); else if (k === 3) vals = n.list(); else if (k === 8) { if (f === 3) refs = n.deltas(); else roles = n.list(); } else if (k === 9 && f === 4) refs = n.deltas(); else if (k === 10 && f === 4) types = n.list(); else return; return true; });
      if (f === 3) on.way!({ id, tags: tagsOf(keys, vals), refs }); else on.relation!({ id, tags: tagsOf(keys, vals), members: refs.map((m, i) => ({ id: m, role: strings[roles[i]!]!, type: (["node", "way", "relation"] as const)[types[i]!]! })) });
      return true;
    }
    return;
  });
}
