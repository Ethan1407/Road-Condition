// 公告文字「某路（A 至 B）」→ 沿著同名道路取出 A、B 之間的線段。對不到就回傳空的，絕不用直線代替。
import type { DraftFile, DraftSegment } from "../../src/lib/draft.ts";
import type { LngLat } from "../../src/lib/gpx.ts";
import type { Way } from "../../src/lib/roads.ts";
import { parseSections, thin, type River } from "./river.ts";

export type Route = { road: string; from: string; to: string };
export type Match = { lines: LngLat[][]; metres: number };
const NUM = "一二三四五六七八九十";
/** 統一寫法：中山路2段、中山路二段 → 中山路二段 */
export const roadKey = (s: string) => s.normalize("NFKC").replaceAll("台", "臺").replace(/\s/g, "").replace(/(\d+)段/g, (_, d: string) => `${+d <= 10 ? NUM[+d - 1] : d}段`);
const NAME = "[\\p{Script=Han}]{1,6}?(?:大道|路|街|橋)(?:[一二三四五六七八九十\\d]{1,2}段)?(?:\\d+巷)?(?:\\d+弄)?", END = `(${NAME})(?:路?口)?`, TO = "起?(?:至|到|~|-|–)", WAY = "(?:往[\\p{Script=Han}]{2,3}方向|(?:南下|北上|東行|西行)?[快慢機]?車道)?";
const FORMS = [new RegExp(`(${NAME})${WAY}\\((?:自|由)?${END}${TO}${END}[^()]{0,3}\\)`, "gu"), new RegExp(`(${NAME})(?:往[東南西北])?[.,，:]${END}${TO}${END}(?=[.,，。;；)路口段間]|$)`, "gu")];
/** 去掉黏在路名前面的動詞、縣市、區名 */
const trim = (s: string) => roadKey(s).replace(/^.*(?:封閉|辦理|管制|路段|範圍|改道|於|[.,:])/u, "").replace(/^(?:期間|及|與|並|將|另)+/u, "").replace(/^.*(?:路|街|大道|橋|段|巷)(?:及|與|和|、)(?=.{3})/u, "").replace(/^(?:.*?[\p{Script=Han}]{2}市|市(?=.{2}區))?(?:.*[\p{Script=Han}]{2}區)?/u, "");
export function parseRoutes(raw: string): Route[] {
  const t = raw.normalize("NFKC").replaceAll("台", "臺").replace(/[ \t]/g, ""), out = new Map<string, Route>();
  for (const re of FORMS) for (const m of t.matchAll(re)) {
    if (/(改道|改行|改走|替代道路)[^。;；]{0,4}$/.test(t.slice(Math.max(0, m.index - 8), m.index)) || /改道|改行|改走/.test(m[1]!)) continue;
    const road = trim(m[1]!), from = trim(m[2]!), to = trim(m[3]!); if (road.length < 3 || from.length < 3 || to.length < 3 || from === to || road === from || road === to) continue;
    out.set(road + from + to, { road, from, to });
  }
  // 省道公告：15K+323(甲路與乙路交叉路口)~16K+535(甲路與丙街、丁街交叉路口)
  for (const m of t.matchAll(/\dK\+\d+\(([^()]{3,40})\)[~至]\d+K\+\d+\(([^()]{3,40})\)/g)) {
    const [a, b] = [corner(m[1]!), corner(m[2]!)]; if (a && b && a.road === b.road && a.cross !== b.cross) out.set(a.road + [a.cross, b.cross].sort().join(""), { road: a.road, from: a.cross, to: b.cross });
  }
  return [...out.values()];
}
/** 「甲路一段與乙路交叉路口」或「甲路一段81巷口」 */
function corner(s: string): { road: string; cross: string } | null {
  const x = new RegExp(`^(${NAME})(?:與|和)(${NAME})`, "u").exec(s); if (x) return { road: roadKey(x[1]!), cross: roadKey(x[2]!) };
  const l = /^(.+?(?:路|街|大道)(?:[一二三四五六七八九十\d]{1,2}段)?)\d+巷/u.exec(s); return l ? { road: roadKey(l[1]!), cross: roadKey(l[0]) } : null;
}

const KX = 111_320 * Math.cos((25 * Math.PI) / 180), KY = 110_770, dist = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY), k = (p: LngLat) => `${p[0]},${p[1]}`;
/** 沒寫幾段時，各段都算 */
export class RouteFinder {
  private byName = new Map<string, Way[]>();
  constructor(ways: Way[]) { for (const w of ways) { if (!w.name || w.cycle) continue; const n = roadKey(w.name), l = this.byName.get(n); if (l) l.push(w); else this.byName.set(n, [w]); } }
  has(name: string) { return this.named(name).length > 0; }
  private named(name: string): Way[] {
    const own = this.byName.get(name) ?? []; if (/[段巷弄]$/.test(name)) return own;
    return [...own, ...[...NUM].flatMap((n) => this.byName.get(`${name}${n}段`) ?? [])];
  }
  /** 每個地方各一個結果；同名道路在不同縣市都符合時會有好幾個 */
  find(r: Route): Match[] {
    const road = this.named(r.road), A = this.named(r.from), B = this.named(r.to); if (!road.length || !A.length || !B.length) return [];
    const pos = new Map<string, LngLat>(), next = new Map<string, Map<string, number>>(), link = (a: LngLat, b: LngLat) => { for (const [x, y] of [[a, b], [b, a]] as const) { pos.set(k(x), x); const m = next.get(k(x)) ?? new Map<string, number>(); m.set(k(y), dist(a, b)); next.set(k(x), m); } };
    // 橋從路的上方跨過時兩邊都沒有節點，要自己算出交點
    const cut = (ws: Way[]): LngLat[] => road.flatMap((w) => w.line.slice(1).flatMap((q, i) => ws.flatMap((o) => o.line.slice(1).flatMap((s, j) => cross(w.line[i]!, q, o.line[j]!, s) ?? [])))), ca = cut(A), cb = cut(B), cuts = [...ca, ...cb];
    for (const w of road) for (let i = 1; i < w.line.length; i++) { const a = w.line[i - 1]!, b = w.line[i]!, on = cuts.filter((p) => k(p) !== k(a) && k(p) !== k(b) && Math.abs(dist(a, p) + dist(p, b) - dist(a, b)) < 0.01).sort((p, q) => dist(a, p) - dist(a, q)), all = [a, ...on, b]; for (let j = 1; j < all.length; j++) if (k(all[j - 1]!) !== k(all[j]!)) link(all[j - 1]!, all[j]!); }
    const touch = (ws: { line: LngLat[] }[], reach: number) => { const cells = new Map<string, LngLat[]>(), c = (p: LngLat, dx = 0, dy = 0) => `${Math.floor(p[0] / 0.0007) + dx},${Math.floor(p[1] / 0.0007) + dy}`; for (const w of ws) for (const p of w.line) { const l = cells.get(c(p)); if (l) l.push(p); else cells.set(c(p), [p]); }
      const hit = new Set<string>(); for (const [id, p] of pos) if ([-1, 0, 1].some((x) => [-1, 0, 1].some((y) => cells.get(c(p, x, y))?.some((q) => dist(p, q) <= reach)))) hit.add(id); return hit; };
    const group = new Map<string, number>(); let g = 0;
    for (const id of pos.keys()) { if (group.has(id)) continue; const todo = [id]; group.set(id, g); while (todo.length) for (const n of next.get(todo.pop()!)!.keys()) if (!group.has(n)) { group.set(n, g); todo.push(n); } g++; }
    const pick = (i: number, a: Set<string>, b: Set<string>): Match | null => { const s = [...a].filter((x) => group.get(x) === i), t = new Set([...b].filter((x) => group.get(x) === i)), p = s.length && t.size ? path(next, s, t) : null; return p && p.metres >= 20 && p.metres <= 15_000 ? { lines: [thin(p.keys.map((x) => pos.get(x)!))], metres: p.metres } : null; };
    const lines: Match[] = [], rest: number[] = [], a = touch([...A, { line: ca }], 25), b = touch([...B, { line: cb }], 25); for (let i = 0; i < g; i++) { const m = pick(i, a, b); if (m) lines.push(m); else rest.push(i); }
    // 分隔的雙向道路，交叉的路常只接到其中一側：另一側放寬到 60 公尺，但長度和位置要相近
    if (lines.length && rest.length) { const wa = touch(A, 60), wb = touch(B, 60); for (const i of rest) { const m = pick(i, wa, wb); if (m && lines.some((l) => Math.abs(l.metres - m.metres) <= Math.max(80, l.metres * 0.25) && near(l, m))) lines.push(m); } }
    // 雙向分開的車道是兩條線，要合成同一個結果
    const out: Match[] = []; for (const l of lines) { const same = out.find((o) => near(o, l)); if (same) same.lines.push(l.lines[0]!); else out.push(l); }
    return out;
  }
  /** 整條路。同名道路在不同地方時各算一個結果 */
  whole(name: string): Match[] {
    const left = this.named(name).map((w) => w.line), out: Match[] = [];
    while (left.length) { const g = [left.pop()!]; for (let more = true; more;) { more = false; for (let i = left.length - 1; i >= 0; i--) if (g.some((x) => x.some((p) => left[i]!.some((q) => dist(p, q) < 150)))) { g.push(left[i]!); left.splice(i, 1); more = true; } }
      out.push({ lines: g.map(thin), metres: g.reduce((s, l) => s + l.slice(1).reduce((n, p, i) => n + dist(l[i]!, p), 0), 0) }); }
    return out.sort((a, b) => b.metres - a.metres);
  }
}
const cross = (a: LngLat, b: LngLat, c: LngLat, d: LngLat): LngLat[] | null => { const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], q = rx * sy - ry * sx; if (!q) return null; const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / q, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / q; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [[a[0] + t * rx, a[1] + t * ry]] : null; };
const near = (o: Match, l: Match) => dist(o.lines[0]![0]!, l.lines[0]![0]!) < 150 || dist(o.lines[0]![0]!, l.lines[0]!.at(-1)!) < 150;
/** 從任一起點到任一終點的最短路 */
function path(next: Map<string, Map<string, number>>, from: string[], to: Set<string>): { keys: string[]; metres: number } | null {
  const cost = new Map(from.map((x) => [x, 0])), prev = new Map<string, string>(), open = new Set(from), done = new Set<string>();
  while (open.size) {
    let at = "", best = Infinity; for (const x of open) if (cost.get(x)! < best) { best = cost.get(x)!; at = x; } open.delete(at); done.add(at);
    if (to.has(at)) { const keys = [at]; while (prev.has(keys[0]!)) keys.unshift(prev.get(keys[0]!)!); return { keys, metres: best }; }
    for (const [n, d] of next.get(at)!) if (!done.has(n) && best + d < (cost.get(n) ?? Infinity)) { cost.set(n, best + d); prev.set(n, at); open.add(n); }
  }
  return null;
}
export const WHOLE = "公告沒有寫清楚起訖點，候選是整條路，實際範圍可能較短，請對照公告確認", GATES = "公告管制的是疏散門，不是一段路。沒有路線可以畫，若不需要請退回";
/** 沒寫起訖點時，公告封的是哪幾條路 */
export function wholeRoads(title: string, raw: string, has: (n: string) => boolean): string[] {
  const t = roadKey(title), text = raw.normalize("NFKC").replace(/\s/g, ""), out: string[] = [], add = (s: string) => { for (let i = 0; i < s.length - 2; i++) if (has(s.slice(i))) { if (!out.includes(s.slice(i))) out.push(s.slice(i)); return; } };
  if (!/封閉|封路|管制/.test(title + text)) return [];
  const list = /(?:管制範圍|管制地點)(?:\(含\))?:([^。;；]{3,60})/.exec(text)?.[1]; for (const m of (list ? roadKey(list) : "").replace(new RegExp(`\\+${NAME}口`, "gu"), "").matchAll(new RegExp(NAME, "gu"))) add(m[0].replace(/^[及與和、]/u, ""));
  if (out.length) return out;
  // 吳興街260巷及284巷18弄：後面省略了路名
  const lane = /([\p{Script=Han}]{2,8}?(?:路|街|大道)(?:[一二三四五六七八九十]段)?)(\d+巷(?:\d+弄)?)(?:及|與|、)(\d+巷(?:\d+弄)?)/u.exec(t); if (lane) { add(lane[1]! + lane[2]!); add(lane[1]! + lane[3]!); return out; }
  const one = new RegExp(NAME, "u").exec(t); if (one) add(one[0]); return out;
}
const RAMP = "公告另外還封了匝道，程式沒有畫，請手動補上";
export const AUTO = "路線是程式依公告文字對到的，請對照公告確認";
/** 只處理還沒動過的草稿：一個路段、沒有路線。回傳 null 代表沒有可以填的 */
export function fillRoutes(d: DraftFile, finder: RouteFinder, river?: River): { draft: DraftFile; matched: number; missed: string[] } | null {
  const [only, more] = d.closure.segments; if (!only || more || only.geometry || only.candidates?.length || !d.excerpt) return null;
  if (river && d.closure.category === "riverside") { const r = fillRiver(d, only, river); if (r) return r; }
  if (/疏散門/.test(d.closure.title + d.excerpt) && /只出不進/.test(d.closure.title + d.excerpt)) return only.problem === GATES ? null : { draft: { ...d, closure: { ...d.closure, segments: [{ ...only, problem: GATES }] } }, matched: 0, missed: [] };
  const routes = parseRoutes(d.excerpt); if (!routes.length) return fillWhole(d, only, finder); const missed: string[] = []; let matched = 0;
  const segments = routes.slice(0, 20).map((r): DraftSegment => {
    const name = `${r.road}（${r.from}至${r.to}）`, base = { name, extent: "exact" as const, level: only.level, direction: only.direction }, got = finder.find(r), geo = (m: Match) => { const l = m.lines.map((x) => x.map(([a, b]): LngLat => [+a.toFixed(5), +b.toFixed(5)])); return l.length === 1 ? { type: "LineString" as const, coordinates: l[0]! } : { type: "MultiLineString" as const, coordinates: l }; };
    if (!got.length) { missed.push(name); return { ...base, geometry: null, problem: `道路資料對不到${[r.road, r.from, r.to].filter((x) => !finder.has(x)).map((x) => `「${x}」`).join("") || "這一段"}，請手動畫線` }; }
    matched++;
    if (got.length > 1) return { ...base, geometry: null, candidates: got.slice(0, 5).map((m, i) => ({ label: `候選 ${i + 1}（${Math.round(m.metres)} 公尺）`, geometry: geo(m) })), problem: "同名道路有好幾處，請選一條" };
    return { ...base, geometry: geo(got[0]!), problem: AUTO };
  });
  return matched ? { draft: { ...d, issues: [...(missed.length ? d.issues : d.issues.filter((x) => x !== "請對照原公告的起訖點畫線")), ...(/封閉[^。;；]{0,20}匝道|匝道[^。;；]{0,10}封閉/.test(d.excerpt) && !d.issues.includes(RAMP) ? [RAMP] : [])], closure: { ...d.closure, segments } }, matched, missed } : fillWhole(d, only, finder);
}
/** 只列成候選，一定要人選 */
function fillWhole(d: DraftFile, only: DraftSegment, finder: RouteFinder): { draft: DraftFile; matched: number; missed: string[] } | null {
  if (d.closure.category === "riverside" || d.closure.category === "race") return null;
  const segments = wholeRoads(d.closure.title, d.excerpt!, (n) => finder.has(n)).slice(0, 10).flatMap((name): DraftSegment[] => {
    const found = finder.whole(name), all = found.filter((m) => m.metres >= Math.max(20, found[0]!.metres * 0.05)); // 太短的是零碎線段 if (!all.length || all.length > 5) return [];
    return [{ ...only, name, extent: "approximate", geometry: null, problem: WHOLE, candidates: all.map((m, i) => ({ label: `${all.length > 1 ? `候選 ${i + 1}：` : ""}整條${name}（${Math.round(m.metres)} 公尺）`, geometry: { type: "MultiLineString" as const, coordinates: m.lines.map((l) => l.map(([a, b]): LngLat => [+a.toFixed(5), +b.toFixed(5)])) }, extent: "approximate" as const })) }];
  });
  return segments.length ? { draft: { ...d, closure: { ...d.closure, segments } }, matched: 0, missed: [] } : null;
}
function fillRiver(d: DraftFile, only: DraftSegment, river: River): { draft: DraftFile; matched: number; missed: string[] } | null {
  const seen = new Set<string>(), hits = parseSections(d.excerpt!).flatMap((s) => { const found = river.find(s), k = JSON.stringify(found.map((f) => [f.line[0], f.line.at(-1)])); if (!found.length || seen.has(k)) return []; seen.add(k); return [{ s, found }]; }); if (!hits.length) return null;
  const segments = hits.map(({ s, found }): DraftSegment => {
    const [f] = found, base = { ...only, name: hits.length === 1 ? only.name : `${s.from.slice(-20)}至${s.to}` }, geo = (l: LngLat[]) => ({ type: "LineString" as const, coordinates: l });
    if (s.cycle && f!.sure) return { ...base, geometry: geo(f!.line), extent: f!.exact ? "exact" : "approximate", problem: f!.exact ? AUTO : "起訖點用公園場地或疏散門的概略位置，請對照公告確認" };
    return { ...base, geometry: null, candidates: found.slice(0, 5).map((x, i) => ({ label: `候選 ${i + 1}：${x.along}（${Math.round(x.metres)} 公尺）`, geometry: geo(x.line), ...(s.cycle && x.exact ? {} : { extent: "approximate" as const }) })), problem: s.cycle ? "公告沒寫清楚是哪一岸或哪一處，請對照公告再選" : "公告封的是汽機車走的路，候選是附近的自行車道，兩者可能不同條，請確認" };
  });
  return { draft: { ...d, closure: { ...d.closure, segments } }, matched: segments.length, missed: [] };
}
