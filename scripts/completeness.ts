// npm run completeness：未來活動每個欄位的完成比例、各縣市封路狀態、過期未查和補不齊的名單。
import { readReach } from "../src/lib/reach-read.ts";
import { NO_REACH } from "../src/lib/reach.ts";
import fs from "node:fs";
import { loadDataset } from "../src/lib/dataset.ts";
import { LEVEL_NAME, levelOf } from "../src/lib/coverage-levels.ts";
import { COUNTIES, type CountyCode } from "../src/lib/counties.ts";
import { completeness, FIELDS, missingList, type Field, type MissingStatus } from "../src/lib/missing.ts";
import { today as todayOf } from "../src/lib/time.ts";
const log = "data/status/closures.json", reach = (fs.existsSync(log) && readReach(JSON.parse(fs.readFileSync(log, "utf8")))) || NO_REACH;
const today = todayOf(), { events } = loadDataset("data", { drafts: false }), status = fs.existsSync("data/status/missing.json") ? (JSON.parse(fs.readFileSync("data/status/missing.json", "utf8")) as MissingStatus) : null;
const c = completeness(events, today, status), pct = (n: number) => `${n}/${c.total}（${Math.round((n / Math.max(1, c.total)) * 100)}%）`;
console.log(`${today} 起的活動共 ${c.total} 場\n\n欄位`);
for (const [k, n] of Object.entries(c.fields)) console.log(`  ${FIELDS[k as Field]}：${pct(n)}`);
console.log(`\n封路\n  已有封路資料：${pct(c.closures.known)}\n  不需要封路：${pct(c.closures.none)}\n  今年還沒公告，有往年資料：${pct(c.closures.past)}\n  還沒公告也沒有往年資料：${pct(c.closures.unknown)}\n\n各縣市（活動、已有封路資料、還沒公告、收集等級）`);
const code = Object.fromEntries(Object.entries(COUNTIES).map(([k, v]) => [v, k])) as Record<string, CountyCode>;
for (const x of c.counties) console.log(`  ${x.name}：${x.total}、${x.known}、${x.unknown}、${LEVEL_NAME[levelOf(code[x.name]!, reach)]}`);
console.log(`\n到了該重查卻還沒查的活動：${c.overdue.length} 場`); for (const e of c.overdue) console.log(`  ${e.startDate}　${e.name}`);
const gaps = missingList(events, today); console.log(`\n缺資料的活動：${gaps.length} 場`); for (const g of gaps) console.log(`  ${g.event.startDate}　${g.event.name}（${g.event.venue.city ?? "沒有縣市"}）缺 ${g.fields.map((f) => FIELDS[f]).join("、")}`);
