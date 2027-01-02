// npm run overture：從 Overture Maps 的公開儲存空間下載台灣範圍的資料，存到 .cache/overture/（不進 git）。
// 道路和設施是 OpenStreetMap 的衍生資料（ODbL），對方提供整批檔案給程式讀取。Geofabrik 等 OSM 整包下載站的 robots.txt 不允許程式下載，所以不用。
import fs from "node:fs";
import path from "node:path";
import { parquetMetadataAsync, parquetReadObjects, type AsyncBuffer } from "hyparquet";
import { compressors } from "hyparquet-compressors";

export const DIR = ".cache/overture";
const HOST = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/", BOX = { w: 118.1, e: 122.2, s: 21.8, n: 26.5 };
type Box = { xmin: number; xmax: number; ymin: number; ymax: number };
export type Row = { id: string; bbox: Box; [k: string]: unknown };
const THEMES: Record<string, { at: string; columns: string[]; keep?: (r: Row) => boolean }> = {
  segment: { at: "theme=transportation/type=segment", columns: ["id", "bbox", "geometry", "subtype", "class", "names", "routes"], keep: (r) => r.subtype === "road" && (!!(r.routes as unknown[] | null)?.length || !!(r.names as { primary?: string } | null)?.primary) },
  infrastructure: { at: "theme=base/type=infrastructure", columns: ["id", "bbox", "geometry", "subtype", "class", "names", "source_tags"], keep: (r) => r.class === "milestone" || !!(r.names as { primary?: string } | null)?.primary },
  land_use: { at: "theme=base/type=land_use", columns: ["id", "bbox", "geometry", "subtype", "class", "names", "source_tags"], keep: (r) => !!(r.names as { primary?: string } | null)?.primary },
  land: { at: "theme=base/type=land", columns: ["id", "bbox", "geometry", "subtype", "class", "names"], keep: (r) => !!(r.names as { primary?: string } | null)?.primary },
  water: { at: "theme=base/type=water", columns: ["id", "bbox", "geometry", "subtype", "class", "names"], keep: (r) => !!(r.names as { primary?: string } | null)?.primary },
  // 只要有名字的建築物（車站、博物館、廟、市場等）；用外框中心當位置，不下載外形
  building: { at: "theme=buildings/type=building", columns: ["id", "bbox", "subtype", "class", "names"], keep: (r) => !!(r.names as { primary?: string } | null)?.primary },
  // 地點（廟、景點、派出所等）：不是 OpenStreetMap 的資料，授權依每筆的來源。只取名字、分類和位置，不取電話和信箱
  place: { at: "theme=places/type=place", columns: ["id", "bbox", "names", "confidence", "basic_category", "operating_status", "sources"], keep: (r) => !!(r.names as { primary?: string } | null)?.primary },
  division: { at: "theme=divisions/type=division", columns: ["id", "bbox", "geometry", "subtype", "class", "names", "country"], keep: (r) => r.country === "TW" },
};
async function get(url: string, range?: [number, number]): Promise<Buffer> {
  for (let n = 0; ; n++) try {
    const r = await fetch(url, range ? { headers: { range: `bytes=${range[0]}-${range[1] - 1}` } } : {}); if (!r.ok) throw new Error(`回應 ${r.status}`); return Buffer.from(await r.arrayBuffer());
  } catch (e) { if (n > 4) throw e; await new Promise((k) => setTimeout(k, 1000 * (n + 1))); }
}
const remote = (url: string, byteLength: number): AsyncBuffer => ({ byteLength, slice: async (s, e = byteLength) => { const b = await get(url, [s, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; } });
const pool = async <T,>(list: T[], n: number, run: (x: T) => Promise<void>) => { const q = [...list]; await Promise.all(Array.from({ length: n }, async () => { for (let x = q.shift(); x !== undefined; x = q.shift()) await run(x); })); };

export async function download(release: string, name: string) {
  const t = THEMES[name]; if (!t) throw new Error(`沒有 ${name}`); const files: { key: string; size: number }[] = [], jobs: { buf: AsyncBuffer; meta: Awaited<ReturnType<typeof parquetMetadataAsync>>; from: number; to: number }[] = [];
  for (let next = ""; ;) {
    const x = (await get(`${HOST}?list-type=2&prefix=release/${release}/${t.at}/${next && `&continuation-token=${encodeURIComponent(next)}`}`)).toString();
    for (const m of x.matchAll(/<Key>([^<]+)<\/Key>[\s\S]*?<Size>(\d+)/g)) files.push({ key: m[1]!, size: +m[2]! }); next = /<NextContinuationToken>([^<]+)/.exec(x)?.[1] ?? ""; if (!next) break;
  }
  if (!files.length) throw new Error(`找不到 ${release} 的 ${name}`);
  // 只讀每個區塊的範圍，再下載碰到台灣的區塊
  let seen = 0; await pool(files, 16, async (f) => {
    const buf = remote(HOST + f.key, f.size), meta = await parquetMetadataAsync(buf, { initialFetchSize: 1 << 19 }); let from = 0; if (++seen % 50 === 0) console.log(`${name} 看過 ${seen}/${files.length} 個檔`);
    for (const g of meta.row_groups) {
      const to = from + Number(g.num_rows), s = new Map(g.columns.map((c) => [c.meta_data!.path_in_schema.join("."), c.meta_data!.statistics])), v = (k: string, side: "min_value" | "max_value") => Number(s.get(`bbox.${k}`)?.[side]);
      if (v("xmin", "min_value") < BOX.e && v("xmax", "max_value") > BOX.w && v("ymin", "min_value") < BOX.n && v("ymax", "max_value") > BOX.s) jobs.push({ buf, meta, from, to }); from = to;
    }
  });
  fs.mkdirSync(DIR, { recursive: true }); const tmp = path.join(DIR, `${name}.part`), fd = fs.openSync(tmp, "w"); let n = 0;
  await pool(jobs, 6, async (j) => {
    const rows = (await parquetReadObjects({ file: j.buf, metadata: j.meta, rowStart: j.from, rowEnd: j.to, columns: t.columns, compressors })) as Row[];
    for (const r of rows) { const b = r.bbox; if (b.xmin < BOX.e && b.xmax > BOX.w && b.ymin < BOX.n && b.ymax > BOX.s && (t.keep?.(r) ?? true)) { fs.writeSync(fd, JSON.stringify(t.columns.includes("geometry") ? { ...r, bbox: undefined } : { ...r, bbox: undefined, geometry: { type: "Point", coordinates: [(b.xmin + b.xmax) / 2, (b.ymin + b.ymax) / 2] } }, (_, v: unknown) => (typeof v === "bigint" ? Number(v) : v)) + "\n"); n++; } }
  });
  fs.closeSync(fd); if (!n) throw new Error(`${name} 沒有資料`); fs.renameSync(tmp, path.join(DIR, `${name}.ndjson`)); console.log(`${name} ${n} 筆`);
}
export function* rows<T>(name: string): Generator<T> {
  const file = path.join(DIR, `${name}.ndjson`); if (!fs.existsSync(file)) { console.error(`沒有 ${file}，請先執行 npm run overture`); process.exit(1); }
  const fd = fs.openSync(file, "r"), buf = Buffer.alloc(1 << 24); let rest = Buffer.alloc(0);
  try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) { const all = Buffer.concat([rest, buf.subarray(0, n)]); let from = 0; for (let i; (i = all.indexOf(10, from)) >= 0; from = i + 1) yield JSON.parse(all.toString("utf8", from, i)) as T; rest = Buffer.from(all.subarray(from)); } } finally { fs.closeSync(fd); }
}
if (process.argv[1]?.endsWith("overture.ts")) {
  const root = (await get(`${HOST}?list-type=2&prefix=release/&delimiter=/`)).toString(), release = [...root.matchAll(/<Prefix>release\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)].map((m) => m[1]!).sort().at(-1); if (!release) throw new Error("找不到版本");
  const only = process.argv.slice(2), names = only.length ? only : Object.keys(THEMES); console.log(`Overture ${release}`);
  for (const n of names) await download(release, n); fs.writeFileSync(path.join(DIR, "release.txt"), release + "\n");
}
