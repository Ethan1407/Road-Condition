// 把已下載的 OSM 道路資料（stage0/cache/*.json）切成小格，給 /review 沿道路貼合。產物在 .cache/roads/，不進 git。
import fs from "node:fs";
import path from "node:path";
import type { LngLat } from "../src/lib/gpx.ts";
import { ROADS_DIR, TILE } from "../src/lib/roads.ts";

type El = { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> };
const SOURCES = ["core", "yms", "linkou", "daxi", "fuxing", "coast", "coast2"].map((n) => `stage0/cache/${n}.json`).filter((f) => fs.existsSync(f));
if (!SOURCES.length) { console.error("找不到道路資料（stage0/cache/）。/review 仍可使用，但只能手動描線。"); process.exit(0); }
const tiles = new Map<string, unknown[]>(), seen = new Set<number>();
for (const f of SOURCES) {
  const els = (JSON.parse(fs.readFileSync(f, "utf8")) as { elements: El[] }).elements, nodes = new Map(els.filter((e) => e.type === "node").map((e) => [e.id, [e.lon!, e.lat!] as LngLat]));
  for (const e of els) {
    const t = e.tags ?? {}, h = t.highway;
    // 不收汽車專用道路，也不收施工中和規劃中的
    if (e.type !== "way" || !h || seen.has(e.id) || /^(motorway|motorway_link|construction|proposed|corridor|elevator|steps|raceway|platform)$/.test(h) || t.motorroad === "yes") continue;
    const line = (e.nodes ?? []).flatMap((n) => { const p = nodes.get(n); return p ? [p] : []; }); if (line.length < 2) continue;
    seen.add(e.id);
    const cycle = h === "cycleway" || ((h === "path" || h === "footway" || h === "pedestrian") && t.bicycle !== undefined && t.bicycle !== "no"), row = [e.id, t.name ?? t.ref ?? "", cycle ? 1 : 0, line];
    if ((h === "path" || h === "footway" || h === "pedestrian") && !cycle) continue;
    const keys = new Set<string>();
    line.forEach((p, i) => { const q = line[i - 1] ?? p; for (let x = Math.floor(Math.min(p[0], q[0]) / TILE); x <= Math.floor(Math.max(p[0], q[0]) / TILE); x++) for (let y = Math.floor(Math.min(p[1], q[1]) / TILE); y <= Math.floor(Math.max(p[1], q[1]) / TILE); y++) keys.add(`${x}_${y}`); });
    for (const k of keys) { const l = tiles.get(k); if (l) l.push(row); else tiles.set(k, [row]); }
  }
}
fs.mkdirSync(ROADS_DIR, { recursive: true });
for (const f of fs.readdirSync(ROADS_DIR)) if (f.endsWith(".json")) fs.unlinkSync(path.join(ROADS_DIR, f));
for (const [k, v] of tiles) fs.writeFileSync(path.join(ROADS_DIR, `${k}.json`), JSON.stringify(v));
console.log(`道路 ${seen.size} 條，${tiles.size} 格`);
