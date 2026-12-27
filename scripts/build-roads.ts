// npm run roads：把 .cache/osm/ 的台灣整包 OSM 檔轉成 /review 沿道路貼合用的小格。產物在 .cache/roads/，不進 git。
// 加上 -- --coverage 會一併更新三市涵蓋範圍 src/lib/coverage.json（會進 git，請看過差異再 commit）。
import fs from "node:fs";
import path from "node:path";
import { ROADS_DIR } from "../src/lib/roads.ts";
import { importOsm, tile } from "./osm-import.ts";
import { PbfError } from "./osm-pbf.ts";

const DIR = ".cache/osm", args = process.argv.slice(2), given = args.find((a) => !a.startsWith("--"));
fs.mkdirSync(DIR, { recursive: true });
const file = given ?? fs.readdirSync(DIR).filter((f) => f.endsWith(".osm.pbf")).sort().map((f) => path.join(DIR, f)).at(-1);
if (!file || !fs.existsSync(file)) { console.error(`找不到道路檔。請用瀏覽器從 https://download.geofabrik.de/asia/taiwan.html 下載 taiwan-latest.osm.pbf，放到：\n${path.resolve(DIR)}\n現有的道路資料沒有變動。`); process.exit(1); }
try {
  const began = Date.now(), { rows, area } = importOsm(file), tiles = tile(rows, area), used = new Set([...tiles.values()].flat().map((r) => r[0]));
  if (used.size < 1000 && !args.includes("--small")) throw new PbfError(`只找到 ${used.size} 條道路，檔案可能不對`);
  // 全部讀完、確認沒問題才換掉舊的
  fs.mkdirSync(ROADS_DIR, { recursive: true });
  for (const f of fs.readdirSync(ROADS_DIR)) if (/^\d+_\d+\.json$/.test(f)) fs.unlinkSync(path.join(ROADS_DIR, f));
  for (const [k, v] of tiles) fs.writeFileSync(path.join(ROADS_DIR, `${k}.json`), JSON.stringify(v));
  if (args.includes("--coverage")) fs.writeFileSync("src/lib/coverage.json", JSON.stringify({ type: "MultiPolygon", coordinates: area }) + "\n");
  console.log(`讀取 ${path.basename(file)}：道路 ${used.size} 條，${tiles.size} 格，${Math.round((Date.now() - began) / 1000)} 秒`);
} catch (e) { if (!(e instanceof PbfError)) throw e; console.error(`${e.message}。現有的道路資料沒有變動。`); process.exit(1); }
