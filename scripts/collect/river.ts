// 河濱公告「A 至 B 自行車道」→ 用地標對照表找出 A、B，再沿著河濱自行車道取線段。找不到或分不清楚就不猜。
import type { LngLat } from "../../src/lib/gpx.ts";
import type { Doors } from "./doors.ts";

export type RiverLine = { name: string; river: string; bank?: "左岸" | "右岸"; parts: LngLat[][] };
export type Landmark = { kind: "gate" | "bridge" | "field" | "door"; name: string; alias?: string; park?: string; /** 橋在哪一條自行車道上 */ line?: string; p: LngLat; /** 整條巷弄的門牌，取離車道最近的 */ any?: LngLat[] };
export type Landmarks = { at: string; sources: { name: string; url: string }[]; lines: RiverLine[]; points: Landmark[] };
export type Section = { from: string; to: string; /** 汽機車走的水防道路和自行車道不一定是同一條 */ cycle: boolean; hint: string };
export type Found = { line: LngLat[]; along: string; metres: number; /** 兩端都是橋，位置準；場地和疏散門只有概略位置 */ exact: boolean; /** 沒有其他可能的位置 */ sure: boolean };

const DIGIT = "一二三四五六七八九", num = (s: string) => s.replace(/[一二三四五六七八九]/g, (c) => String(DIGIT.indexOf(c) + 1)), KX = 111_320 * Math.cos((25 * Math.PI) / 180), KY = 110_770, dist = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
const tidy = (s: string) => s.normalize("NFKC").replaceAll("台", "臺").replace(/[ \t]/g, "");
const PATH = "(?:自行車道|汽機車道|機車道|水防道路|防汛道路|巡防道路|堤外便道|便道|路段)";
/** 同一段常在標題和內文各寫一次，寫法略有不同 */
export function parseSections(raw: string): Section[] {
  const t = tidy(raw), out: Section[] = [];
  for (const m of t.matchAll(new RegExp(`([^「」。;；,\\n]{2,40}?)(?:至|到)([^「」。;；,\\n]{2,30}?)(${PATH})`, "gu"))) {
    const from = m[1]!, to = m[2]!; if (/\d[月/日時]?$/.test(from) || /^\d+[月/日時]/.test(to)) continue; // 日期、時間
    out.push({ from, to, cycle: m[3] === "自行車道" && !/機車道|水防|防汛|巡防/.test(from), hint: t.slice(Math.max(0, m.index - 30), m.index + m[0].length) });
  }
  return out;
}
const parkKey = (s: string) => s.replace(/河濱公園|河濱|公園|紀念|水岸|[()（）]|左岸|右岸|士林岸|社子岸|溪洲/g, "");
/** 文字裡提到的地標；提到好幾個時取 end 那一側的。橋名允許少一個「大」字（華翠橋＝華翠大橋） */
export function pointsIn(s: string, context: string, all: Landmark[], end: "first" | "last" = "last"): Landmark[] {
  const t = tidy(s), found: { at: number; to: number; points: Landmark[] }[] = [], add = (at: number, len: number, points: Landmark[]) => { if (points.length) found.push({ at, to: at + len, points }); };
  for (const m of t.matchAll(/(基|淡|新|景|內)([一二三四五六七八九\d]{1,2})(-\d)?號?/g)) { const code = `${m[1]}${num(m[2]!)}${m[3] ?? ""}`; add(m.index, m[0].length, all.filter((p) => p.kind === "gate" && p.name === code)); }
  const said = (park: string) => !!parkKey(park) && (t.includes(parkKey(park)) || tidy(context).includes(`${parkKey(park)}河濱`));
  for (const m of t.matchAll(/(?<![基淡新景內\d-])(\d{1,2}(?:-\d)?)號(?:疏散門|水門)/g)) add(m.index, m[0].length, all.filter((p) => p.kind === "gate" && p.name.slice(1) === m[1] && !!p.park && said(p.park)));
  for (const n of new Set(all.filter((p) => p.kind === "bridge").map((p) => p.name))) for (const x of new Set([n, n.replace(/大橋$/, "橋"), n.replace(/高架道路$/, "高架橋")])) { const m = new RegExp(`(?:^|[^\\p{Script=Han}]|公園|河濱|左岸|右岸|溪|河|區|堤外|及|與)(${x})`, "u").exec(t); if (m) add(m.index + m[0].length - x.length, x.length, all.filter((p) => p.kind === "bridge" && p.name === n)); }
  for (const m of t.matchAll(/溜冰場|網球場|籃球場|足球場|棒球場|壘球場|橄欖球場|槌球場|木球場/g)) { const own = all.filter((p) => p.kind === "field" && p.name === m[0] && said(p.park!)), exact = own.filter((p) => t.includes(parkKey(p.park!))); add(m.index, m[0].length, exact.length ? exact : own); }
  found.sort((x, y) => (end === "last" ? y.to - x.to : x.at - y.at) || y.to - y.at - (x.to - x.at)); return found[0]?.points ?? [];
}
export class River {
  private data: Landmarks; private doors: Doors | null; private graphs = new Map<string, LngLat[]>();
  constructor(data: Landmarks, doors: Doors | null = null) { this.data = data; this.doors = doors; }
  /** 把各段依序接起來，並補點到每 15 公尺一個 */
  private track(l: RiverLine): LngLat[] {
    let g = this.graphs.get(l.name); if (g) return g; const best = l.parts.reduce((a, b) => (length(b) > length(a) ? b : a)), rest = l.parts.filter((p) => p !== best); let out = [...best];
    for (let more = true; more;) { more = false; for (const p of [...rest]) for (const q of [p, [...p].reverse()]) { if (dist(out.at(-1)!, q[0]!) < 60) out = [...out, ...q]; else if (dist(out[0]!, q.at(-1)!) < 60) out = [...q, ...out]; else continue; rest.splice(rest.indexOf(p), 1); more = true; break; } }
    g = out.flatMap((p, i) => { const a = out[i - 1]; if (!a) return [p]; const n = Math.max(1, Math.ceil(dist(a, p) / 15)); return Array.from({ length: n }, (_, k): LngLat => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]); }); this.graphs.set(l.name, g); return g;
  }
  /** 只有一個結果才算確定 */
  find(s: Section): Found[] {
    const context = s.hint, da = this.doors?.find(s.from), db = this.doors?.find(s.to, s.from), A = da ? [da] : pointsIn(s.from, context, this.data.points), B = db ? [db] : pointsIn(s.to, context, this.data.points, "first"); if (!A.length || !B.length) return [];
    const bank = /左岸/.test(context) ? "左岸" : /右岸/.test(context) ? "右岸" : undefined, out: (Omit<Found, "sure"> & { off: number })[] = [], short = new Set<string>();
    for (const l of this.data.lines) {
      if (bank && l.bank && l.bank !== bank) continue; const t = this.track(l), snap = (p: Landmark) => { if (p.line && p.line !== l.name) return null; let i = 0, d = Infinity; t.forEach((q, k) => { for (const o of p.any ?? [p.p]) { const x = dist(o, q); if (x < d) { d = x; i = k; } } }); return d <= 200 ? { i, d } : null; };
      for (const a of A) for (const b of B) { const x = snap(a), y = snap(b); if (!x || !y) continue; const line = t.slice(Math.min(x.i, y.i), Math.max(x.i, y.i) + 1); if (x.i > y.i) line.reverse(); const metres = length(line); if (metres < 50) short.add(l.name); else if (metres <= 8000) out.push({ line: thin(line), along: l.name, metres, exact: a.kind === "bridge" && b.kind === "bridge" && x.d < 30 && y.d < 30, off: x.d + y.d }); }
    }
    // 兩岸都符合時，公園的場地或疏散門明顯離其中一岸近，才採用那一岸
    out.sort((a, b) => a.off - b.off); const clear = out[1] && out[1].along !== out[0]!.along && out[1].off - out[0]!.off > 100 && !out.slice(2).some((o) => o.along === out[0]!.along) ? out.slice(0, 1) : out;
    // 另一岸的兩個地標幾乎在同一點，也是一種可能，不能當作沒有
    const sure = clear.length === 1 && ![...short].some((n) => n !== clear[0]!.along);
    return clear.map(({ off, ...x }) => { void off; return { ...x, sure }; });
  }
}
function length(l: LngLat[]) { return l.slice(1).reduce((s, p, i) => s + dist(l[i]!, p), 0); }
/** 補的點在直線上，存檔前去掉 */
export function thin(l: LngLat[]): LngLat[] { const out = [l[0]!]; for (let i = 1; i < l.length - 1; i++) { const a = out.at(-1)!, b = l[i]!, c = l[i + 1]!, area = Math.abs((b[0] - a[0]) * KX * (c[1] - a[1]) * KY - (c[0] - a[0]) * KX * (b[1] - a[1]) * KY); if (area / Math.max(dist(a, c), 1) > 0.7) out.push(b); } return [...out, l.at(-1)!].map(([x, y]): LngLat => [+x.toFixed(5), +y.toFixed(5)]); }
