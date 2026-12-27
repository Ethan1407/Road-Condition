// npm run landmarks：建立河濱地標對照表 scripts/collect/landmarks.json（會進 git）。來源是臺北市政府開放資料，橋的位置用本機道路資料和河濱自行車道的交點算出來。
// 只在資料要更新時由使用者執行，每天的收集不會跑。
import fs from "node:fs";
import path from "node:path";
import type { LngLat } from "../src/lib/gpx.ts";
import { ROADS_DIR } from "../src/lib/roads.ts";
import { toIso } from "../src/lib/time.ts";
import { Fetcher } from "./collect/http.ts";
import type { Landmark, Landmarks, RiverLine } from "./collect/river.ts";

const at = (d: string, r: string) => `https://data.taipei/api/dataset/${d}/resource/${r}/download`;
const FROM = {
  line: { name: "臺北市自行車道（河濱）", page: "https://data.gov.tw/dataset/143892", url: at("4fefd1b3-58b9-4dab-af00-724c715b0c58", "0912d803-688f-493a-b682-27da729ed593") },
  gate: { name: "臺北市疏散門資訊", page: "https://data.gov.tw/dataset/143891", url: at("443dc687-92b6-4ffd-8dc0-23738437b571", "47cffd30-3527-45af-b709-6f76772e3cfb") },
  bridge: { name: "臺北市自行車可通行之橋樑", page: "https://data.gov.tw/dataset/144066", url: at("16916569-a274-49ea-b0b4-cdbffeaefeeb", "515f03eb-d757-4a1b-a1e9-cbd680d01590") },
  sport: { name: "臺北市政府體育局所轄河濱及市區公園運動場地位置表", page: "https://data.gov.tw/dataset/166850", url: at("d540c002-9946-498b-bc88-1040db9e344f", "e1545dd4-cc24-4c16-b81f-3fc2752d379b") },
} as const;
const f = new Fetcher(), read = async (u: string) => { const b = await f.bytes(u), t = b.toString("utf8"); return (t.includes("\uFFFD") ? new TextDecoder("big5").decode(b) : t).replace(/^\uFEFF/, ""); };
const csv = (t: string) => t.split(/\r?\n/).slice(1).filter(Boolean).map((l) => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, "").trim()));
const r5 = (p: readonly number[]): LngLat => [+p[0]!.toFixed(5), +p[1]!.toFixed(5)], ok = (p: LngLat) => p[0] > 121 && p[0] < 122 && p[1] > 24.5 && p[1] < 25.5;

const kml = await read(FROM.line.url), lines: RiverLine[] = kml.split("<Placemark>").slice(1).map((p) => {
  const full = /<name>([^<]*)/.exec(p)![1]!, name = full.replace(/\s*[A-Z].*$/, "");
  return { name, river: name.replace(/河濱.*|自行車道.*/, ""), ...(/左岸/.test(name) ? { bank: "左岸" as const } : /右岸/.test(name) ? { bank: "右岸" as const } : {}), parts: [...p.matchAll(/<LineString>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)].map((m) => m[1]!.trim().split(/\s+/).map((c) => r5(c.split(",").map(Number)))) };
});
if (lines.length < 5 || lines.some((l) => !l.parts.length || !l.parts.flat().every(ok))) throw new Error("河濱自行車道的格式變了，沒有更新");
const points: Landmark[] = [];
for (const [park, name, , x, y] of csv(await read(FROM.gate.url))) { const [code, alias] = name!.split(","), p = r5([+x!, +y!]); if (ok(p)) points.push({ kind: "gate", name: code!, ...(alias ? { alias } : {}), ...(park && park !== "-" ? { park } : {}), p }); }
const groups = new Map<string, LngLat[]>();
for (const [, park, type, y, x] of csv(await read(FROM.sport.url))) { const p = r5([+x!, +y!]); if (!/河濱/.test(park!) || !ok(p)) continue; const k = `${park}|${type!.replace(/[(（].*?[)）]|[A-Z\d]+$/g, "").replace(/[A-Z\d]+$/, "").replace(/競速/, "")}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(p); }
for (const [k, ps] of groups) { // 同一種場地靠在一起就算一個地標，分散的分開放
  const [park, name] = k.split("|") as [string, string], near: LngLat[][] = []; for (const p of ps) { const g = near.find((n) => n.some((q) => Math.hypot((p[0] - q[0]) * 100890, (p[1] - q[1]) * 110770) < 150)); if (g) g.push(p); else near.push([p]); }
  for (const g of near) points.push({ kind: "field", name, park, p: r5([g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length]) });
}
// 橋：和河濱自行車道相交的地方，左右岸各一個
const ways = new Map<number, [string, LngLat[]]>(); for (const t of fs.readdirSync(ROADS_DIR)) if (/^\d+_\d+\.json$/.test(t)) for (const [id, name, , line] of JSON.parse(fs.readFileSync(path.join(ROADS_DIR, t), "utf8")) as [number, string, 0 | 1, LngLat[]][]) if (/(橋|高架道路)$/.test(name)) ways.set(id, [name.replaceAll("台", "臺"), line]);
const cross = (a: LngLat, b: LngLat, c: LngLat, d: LngLat): LngLat | null => { const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], q = rx * sy - ry * sx; if (!q) return null; const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / q, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / q; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null; };
for (const l of lines) { const hit = new Map<string, LngLat[]>(); for (const part of l.parts) for (let i = 1; i < part.length; i++) for (const [name, w] of ways.values()) for (let j = 1; j < w.length; j++) { const p = cross(part[i - 1]!, part[i]!, w[j - 1]!, w[j]!); if (p) (hit.get(name) ?? hit.set(name, []).get(name)!).push(p); }
  for (const [name, ps] of hit) { const c = r5([ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]); if (ps.every((p) => Math.hypot((p[0] - c[0]) * 100890, (p[1] - c[1]) * 110770) < 200)) points.push({ kind: "bridge", name, line: l.name, p: c }); } }
// 道路資料沒有名字的橋（例如景美溪），用牽引道的位置補
for (const [, , where, y, x] of csv(await read(FROM.bridge.url))) {
  const name = /^(\S+?橋)(?:左岸|右岸)?自行車牽引道/.exec(where!)?.[1]?.replaceAll("台", "臺"), p = r5([+x!, +y!]); if (!name || !ok(p)) continue;
  const near = lines.map((l) => ({ l, d: Math.min(...l.parts.flat().map((q) => Math.hypot((p[0] - q[0]) * 100890, (p[1] - q[1]) * 110770))) })).sort((m, n) => m.d - n.d)[0]!; if (near.d < 150 && !points.some((q) => q.kind === "bridge" && q.name === name && q.line === near.l.name)) points.push({ kind: "bridge", name, line: near.l.name, p });
}
if (points.filter((p) => p.kind === "gate").length < 30 || points.filter((p) => p.kind === "bridge").length < 20) throw new Error("地標太少，可能格式變了，沒有更新");
const out: Landmarks = { at: toIso(Date.now()), sources: Object.values(FROM).map(({ name, page }) => ({ name, url: page })), lines, points };
fs.writeFileSync("scripts/collect/landmarks.json", JSON.stringify(out).replace(/(\{"kind"|\{"name":"[^"]*","river")/g, "\n$1") + "\n");
const n = (k: Landmark["kind"]) => points.filter((p) => p.kind === k).length; console.log(`河濱自行車道 ${lines.length} 條、疏散門 ${n("gate")}、橋 ${n("bridge")}、運動場地 ${n("field")}`);
for (const l of lines) console.log(`  ${l.name}：${points.filter((p) => p.line === l.name).map((p) => p.name).join("、")}`);
