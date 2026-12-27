// 驗證 data/ 並產生 public/data/。加 --drafts 才會包含未審核的草稿（只給本機預覽用）。
import fs from "node:fs";
import { loadDataset } from "../src/lib/dataset.ts";
import { publish } from "../src/lib/publish.ts";

const drafts = process.argv.includes("--drafts"), root = process.env.REVIEW_ROOT, out = process.env.DATA_OUT;
if ((drafts || root || out) && process.env.VERCEL) { console.error("正式環境不能包含草稿或練習資料"); process.exit(1); }
if (!!root !== !!out) { console.error("REVIEW_ROOT 和 DATA_OUT 要一起設定"); process.exit(1); }
try {
  const d = loadDataset(root ?? "data", { drafts });
  publish(d, out ?? "public/data");
  fs.mkdirSync("public/maplibre", { recursive: true });
  for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) fs.copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/maplibre/${f}`);
  console.log(`資料通過驗證：封路 ${d.closures.length} 筆、活動 ${d.events.length} 場${drafts ? `（含草稿 ${d.draftIds.length} 筆，僅供本機預覽）` : ""}`);
} catch (e) { console.error((e as Error).message); process.exit(1); }
