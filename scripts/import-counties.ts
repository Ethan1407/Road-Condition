// 產生 src/lib/counties.json：22 縣市的界線。
// 資料：npm 套件 taiwan-atlas（MIT，Daniel Kao），由內政部「鄉鎮市區界線」（data.gov.tw 7441，政府資料開放授權）整理。
// 內政部的下載主機 tgos.tw 以 robots.txt 拒絕程式抓取，所以不從那裡下載。
// 用法：npm pack taiwan-atlas 解壓縮後，node scripts/import-counties.ts <counties-10t.json>。界線很少變動，平常不用重跑。
import fs from "node:fs";
import { countyCode, COUNTIES, type CountyCode } from "../src/lib/counties.ts";

type P = [number, number];
const file = process.argv[2]; if (!file) { console.error("請給 counties-10t.json 的路徑"); process.exit(1); }
const topo = JSON.parse(fs.readFileSync(file, "utf8")) as { transform: { scale: P; translate: P }; arcs: P[][]; objects: { counties: { geometries: { type: "Polygon" | "MultiPolygon"; arcs: number[][] | number[][][]; properties: Record<string, string> }[] } } };
const { scale, translate } = topo.transform, TOL = 0.0005; // 約 50 公尺

function simplify(l: P[]): P[] {
  if (l.length < 3) return l;
  const a = l[0]!, b = l.at(-1)!, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy); let worst = 0, at = 0;
  l.forEach((p, i) => { const e = d ? Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / d : Math.hypot(p[0] - a[0], p[1] - a[1]); if (e > worst) { worst = e; at = i; } });
  return worst > TOL ? [...simplify(l.slice(0, at + 1)).slice(0, -1), ...simplify(l.slice(at))] : [a, b];
}
const round = (n: number) => Math.round(n * 1e4) / 1e4;
// 先簡化共用的弧線再組成環，相鄰縣市的邊界才會完全相同
const arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return simplify(arc.map(([dx, dy]): P => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; })).map(([a, b]): P => [round(a), round(b)]); });
const ring = (ids: number[]) => ids.flatMap((i, k) => { const a = i < 0 ? [...arcs[~i]!].reverse() : arcs[i]!; return k ? a.slice(1) : a; });
const area = (r: P[]) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]!; return n + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

const out: Partial<Record<CountyCode, P[][]>> = {};
for (const g of topo.objects.counties.geometries) {
  const name = Object.values(g.properties).find((v) => typeof v === "string" && countyCode(v)), code = name && countyCode(name);
  if (!code) throw new Error(`不認得的縣市：${JSON.stringify(g.properties)}`);
  const rings = (g.type === "Polygon" ? g.arcs as number[][] : (g.arcs as number[][][]).flat()).map(ring);
  out[code] = rings.filter((r) => r.length >= 4 && area(r) >= 1e-6); // 小於約 0.01 平方公里的礁岩不留
}
const missing = Object.keys(COUNTIES).filter((c) => !out[c as CountyCode]?.length); if (missing.length) throw new Error(`缺少 ${missing.join("、")}`);
fs.writeFileSync("src/lib/counties.json", JSON.stringify(out));
console.log(Object.entries(out).map(([k, r]) => `${k} ${r.length} 環 ${r.reduce((n, x) => n + x.length, 0)} 點`).join("\n"), fs.statSync("src/lib/counties.json").size);
