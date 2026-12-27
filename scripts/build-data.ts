// 驗證 data/ 並產生 public/data/。加 --drafts 才會包含未審核的草稿（只給本機預覽用）。
import fs from "node:fs";
import path from "node:path";
import { loadDataset, split } from "../src/lib/dataset.ts";
import { toIcs } from "../src/lib/events.ts";

const drafts = process.argv.includes("--drafts");
if (drafts && process.env.VERCEL) { console.error("正式環境不能包含草稿"); process.exit(1); }
const out = "public/data";
try {
  const d = loadDataset("data", { drafts }), s = split(d);
  const write = (f: string, v: unknown) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)); };
  fs.rmSync(out, { recursive: true, force: true }); // 這個資料夾完全由本腳本產生
  write("index.json", s.index); write("closures/open.json", s.open);
  for (const [m, v] of Object.entries(s.closures)) write(`closures/${m}.json`, v);
  for (const [m, v] of Object.entries(s.events)) write(`events/${m}.json`, v);
  for (const e of d.events) write(`ics/${e.id}.ics`, toIcs(e, e.sources[0]!.fetchedAt));
  fs.mkdirSync("public/maplibre", { recursive: true });
  for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) fs.copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/maplibre/${f}`);
  console.log(`資料通過驗證：封路 ${d.closures.length} 筆、活動 ${d.events.length} 場${drafts ? `（含草稿 ${d.draftIds.length} 筆，僅供本機預覽）` : ""}`);
} catch (e) { console.error((e as Error).message); process.exit(1); }
