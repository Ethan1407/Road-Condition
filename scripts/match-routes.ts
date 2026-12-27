// npm run routes：把草稿文字裡的「某路（A 至 B）」對到地圖。只在使用者的電腦上跑，需要 npm run roads 產生的道路資料。預設只印結果，加 --write 才寫入。
import fs from "node:fs";
import path from "node:path";
import { draftSchema } from "../src/lib/draft.ts";
import { ROADS_DIR, type Way } from "../src/lib/roads.ts";
import type { LngLat } from "../src/lib/gpx.ts";
import { writeJson } from "./collect/keep.ts";
import { Doors, type DoorBook } from "./collect/doors.ts";
import { River, type Landmarks } from "./collect/river.ts";
import { fillRoutes, RouteFinder } from "./collect/routes.ts";

const dir = path.join(process.env.REVIEW_ROOT ?? "data", "drafts/closures"), tiles = fs.existsSync(ROADS_DIR) ? fs.readdirSync(ROADS_DIR).filter((f) => /^\d+_\d+\.json$/.test(f)) : [], write = process.argv.includes("--write");
if (!tiles.length) { console.log("還沒有道路資料，略過路線比對。"); process.exit(0); }
const ways = new Map<number, Way>(); for (const f of tiles) for (const [id, name, c, line] of JSON.parse(fs.readFileSync(path.join(ROADS_DIR, f), "utf8")) as [number, string, 0 | 1, LngLat[]][]) ways.set(id, { id, name, cycle: c === 1, line });
const river = new River(JSON.parse(fs.readFileSync("scripts/collect/landmarks.json", "utf8")) as Landmarks, fs.existsSync(".cache/doors.json") ? new Doors(JSON.parse(fs.readFileSync(".cache/doors.json", "utf8")) as DoorBook) : null), finder = new RouteFinder([...ways.values()]); let drafts = 0, matched = 0, missed = 0, choices = 0;
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".json")).sort() : []) {
  const file = path.join(dir, f), p = draftSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8"))); if (!p.success) continue; const r = fillRoutes(p.data, finder, river); if (!r) continue;
  drafts++; matched += r.draft.closure.segments.filter((s) => s.geometry).length; choices += r.draft.closure.segments.filter((s) => s.candidates).length; missed += r.missed.length; if (write) writeJson(file, draftSchema.parse(r.draft));
  console.log(`${path.basename(f).slice(0, 10)} ${p.data.closure.title.slice(0, 30)}`); for (const s of r.draft.closure.segments) console.log(`   ${s.geometry ? "對到" : s.candidates ? `${s.candidates.length} 條候選` : "對不到"}　${s.name}${s.geometry ? "" : `　${s.problem}`}`);
}
console.log(`路線比對：${drafts} 筆草稿，對到 ${matched} 段、有候選 ${choices} 段、對不到 ${missed} 段${write ? "" : "（還沒寫入）"}`);
