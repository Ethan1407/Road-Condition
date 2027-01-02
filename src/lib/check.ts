// 路線與封路比對。純計算，在 Web Worker 裡執行。
import inside from "@turf/boolean-point-in-polygon";
import type { MultiPolygon, Polygon, Position } from "geojson";
import { CHECK } from "./check-config.ts";
import { windowsOn } from "./closures.ts";
import { COUNTY_CODES, type CountyCode } from "./counties.ts";
import { meters, type LngLat } from "./gpx.ts";
import { hasLine } from "./live-closure.ts";
import type { Closure, Segment } from "./schema.ts";
import { addDays, dayRange, ms, today, type Window } from "./time.ts";

// 20 公尺等級的距離用平面座標計算。在北臺灣與實際長度的誤差約 0.5%，比逐點算球面距離快很多。
const KY = 110_770, KX = 111_320 * Math.cos((25 * Math.PI) / 180);

/** 每 10 公尺取樣後的路線 */
export type Track = { n: number; x: Float64Array; y: Float64Array; lng: Float64Array; lat: Float64Array; /** 累積里程（公尺） */ dist: Float64Array; piece: Int32Array; hx: Float64Array; hy: Float64Array; totalM: number };

export function prepare(pieces: LngLat[][]): Track {
  const lng: number[] = [], lat: number[] = [], dist: number[] = [], piece: number[] = [];
  let offset = 0;
  pieces.forEach((pts, k) => {
    const add = (p: LngLat, d: number) => { lng.push(p[0]); lat.push(p[1]); dist.push(offset + d); piece.push(k); };
    let run = 0, next = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, len = meters(a, b);
      for (; len > 0 && next < run + len; next += CHECK.stepM) { const f = (next - run) / len; add([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], next); }
      run += len;
    }
    add(pts.at(-1)!, run); offset += run;
  });
  const n = lng.length, x = Float64Array.from(lng, (v) => v * KX), y = Float64Array.from(lat, (v) => v * KY), hx = new Float64Array(n), hy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let a = i, b = i;
    while (a > 0 && i - a < CHECK.headingSpan && piece[a - 1] === piece[i]) a--;
    while (b < n - 1 && b - i < CHECK.headingSpan && piece[b + 1] === piece[i]) b++;
    const dx = x[b]! - x[a]!, dy = y[b]! - y[a]!, l = Math.hypot(dx, dy) || 1;
    hx[i] = dx / l; hy[i] = dy / l;
  }
  return { n, x, y, lng: Float64Array.from(lng), lat: Float64Array.from(lat), dist: Float64Array.from(dist), piece: Int32Array.from(piece), hx, hy, totalM: offset };
}

export type Kind = "along" | "crossing" | "parallel" | "near" | "area";
export type Result = "hit" | "confirm" | "clear";
export type Encounter = {
  closureId: string; segmentIndex: number; kind: Kind; result: Result;
  /** 為什麼要請使用者確認 */
  reasons: string[];
  fromM: number; toM: number;
  /** 預估經過時間（epoch 毫秒），不含緩衝 */
  passFrom: number; passTo: number;
  windows: Window[];
};
export type CheckOptions = { start: number; speedKmh: number };

type Target = { closure: Closure; index: number; segment: Segment; area: Polygon | MultiPolygon | null; length: number };
/** 路線和一個封路路段相遇的一次。只看位置，和時間無關，所以換出發時間不用重算 */
export type Contact = { closure: Closure; index: number; place: Place; reasons: string[] };
type Hit = { i: number; d: number; /** 路線方向與封路線方向的內積 */ dot: number; in: boolean };
/** 公告寫「之後看路況決定」時，預定結束後多久內仍請使用者確認 */
const REOPEN_MS = 12 * 3600_000;
const COS = Math.cos((CHECK.alignedDeg * Math.PI) / 180), CELL = 50;
const key = (cx: number, cy: number) => cx * 1_000_000 + cy;

/** 空間比對：路線會碰到哪些封路路段 */
export function findContacts(t: Track, closures: Closure[]): Contact[] {
  if (!t.n) return [];
  const replaced = new Set(closures.filter((c) => c.status !== "cancelled").flatMap((c) => c.supersedes ?? [])), targets: Target[] = [];
  for (const closure of closures) {
    if (closure.status === "cancelled" || replaced.has(closure.id) || !hasLine(closure)) continue;
    closure.segments.forEach((segment, index) => targets.push({ closure, index, segment, area: segment.geometry.type === "Polygon" || segment.geometry.type === "MultiPolygon" ? segment.geometry : null, length: 0 }));
  }
  const hits = findHits(t, targets);
  return targets.flatMap((g, k) => splitRuns(t, hits[k]!).flatMap((run) => { const p = place(t, g, run); return p ? [{ closure: g.closure, index: g.index, place: p, reasons: doubts(g, p) }] : []; }));
}
/** 依出發時間和均速，判斷每次相遇時有沒有封閉 */
export function timeContacts(t: Track, contacts: Contact[], o: CheckOptions): Encounter[] {
  if (!t.n) return [];
  const timeAt = (m: number) => o.start + (m / 1000 / o.speedKmh) * 3600_000;
  const bufferAt = (m: number) => Math.max(CHECK.bufferMin * 60_000, (timeAt(m) - o.start) * CHECK.bufferRatio);
  // 緩衝可能跨到前一天或後一天，所以多取幾天的時段；最後只列出騎乘當天的
  const end = timeAt(t.totalM), firstDay = today(o.start), lastDay = today(end), days: string[] = [];
  for (let d = today(o.start - bufferAt(0) - REOPEN_MS); d <= today(end + bufferAt(t.totalM)); d = addDays(d, 1)) days.push(d);
  const ridden = [dayRange(firstDay)[0], dayRange(lastDay)[1]] as const, known = new Map<Segment, Window[]>(), out: Encounter[] = [];
  const windowsOf = (c: Closure, s: Segment) => { let w = known.get(s); if (!w) { w = [...new Map(days.flatMap((d) => windowsOn(c, s, d)).map((v) => [v.start + v.end, v])).values()].sort((a, b) => ms(a.start) - ms(b.start)); known.set(s, w); } return w; };
  for (const { closure, index, place: p, reasons: doubt } of contacts) {
    const all = windowsOf(closure, closure.segments[index]!); if (!all.length) continue;
    const passFrom = timeAt(p.fromM), passTo = timeAt(p.toM), b0 = bufferAt(p.fromM), b1 = bufferAt(p.toM);
    const overlaps = (w: Window, a: number, b: number) => ms(w.start) <= b && ms(w.end) > a;
    const near = all.filter((w) => overlaps(w, passFrom - b0, passTo + b1)), now = near.some((w) => overlaps(w, passFrom, passTo));
    const unsure = !near.length && closure.reopenUnsure ? all.filter((w) => ms(w.end) <= passTo + b1 && ms(w.end) > passFrom - REOPEN_MS) : [];
    const windows = all.filter((w) => near.includes(w) || unsure.includes(w) || overlaps(w, ridden[0], ridden[1] - 1));
    if (!windows.length) continue;
    const reasons = near.length ? [...(now ? [] : ["經過時間和封閉時段很接近"]), ...doubt] : unsure.length ? ["預定的結束時間已過，但公告說要看路況決定是否開放", ...doubt] : [];
    out.push({ closureId: closure.id, segmentIndex: index, kind: p.kind, result: !near.length && !unsure.length ? "clear" : reasons.length ? "confirm" : "hit", reasons, fromM: p.fromM, toM: p.toM, passFrom, passTo, windows });
  }
  return dropEchoes(out).sort((a, b) => a.fromM - b.fromM || a.toM - b.toM);
}
export const checkRoute = (t: Track, closures: Closure[], o: CheckOptions): Encounter[] => timeContacts(t, findContacts(t, closures), o);

/** 一個出發時間的結果。數量和逐一檢查時畫面上列的項目數相同 */
export type Cell = { start: number; hit: number; confirm: number; /** 會遇到和請確認的路段合計（公尺），重疊的只算一次 */ meters: number };
export function compareStarts(t: Track, contacts: Contact[], starts: number[], speedKmh: number): Cell[] {
  return starts.map((start) => {
    const groups = groupEncounters(timeContacts(t, contacts, { start, speedKmh })).filter((g) => g.result !== "clear"), spans = groups.flatMap((g) => g.items.map((e) => [e.fromM, e.toM] as const)).sort((a, b) => a[0] - b[0]);
    let meters = 0, to = -1; for (const [a, b] of spans) { meters += Math.max(0, b - Math.max(a, to)); to = Math.max(to, b); }
    return { start, hit: groups.filter((g) => g.result === "hit").length, confirm: groups.filter((g) => g.result === "confirm").length, meters: Math.round(meters) };
  });
}
/** 先比會遇到的數量，再比請確認的數量，再比受影響的長度；都一樣就早的在前 */
export const rankCells = (cells: Cell[]) => [...cells].sort((a, b) => a.hit - b.hit || a.confirm - b.confirm || a.meters - b.meters || a.start - b.start);

/** 用網格索引找出每個封路路段附近的取樣點 */
function findHits(t: Track, targets: Target[]): Hit[][] {
  const ax: number[] = [], ay: number[] = [], bx: number[] = [], by: number[] = [], owner: number[] = [], grid = new Map<number, number[]>();
  const hits: Hit[][] = targets.map(() => []);
  targets.forEach((g, k) => {
    const geo = g.segment.geometry, lines: Position[][] = geo.type === "LineString" ? [geo.coordinates] : geo.type === "MultiPolygon" ? geo.coordinates.flat() : geo.coordinates;
    for (const line of lines) for (let i = 1; i < line.length; i++) {
      const x0 = line[i - 1]![0]! * KX, y0 = line[i - 1]![1]! * KY, x1 = line[i]![0]! * KX, y1 = line[i]![1]! * KY, len = Math.hypot(x1 - x0, y1 - y0);
      if (!len) continue;
      const id = ax.push(x0) - 1; ay.push(y0); bx.push(x1); by.push(y1); owner.push(k); g.length += len;
      // 長線切成小段再放進網格，斜線才不會佔滿整個外框
      const parts = Math.ceil(len / CELL), cells = new Set<number>();
      for (let p = 0; p < parts; p++) {
        const u0 = x0 + ((x1 - x0) * p) / parts, v0 = y0 + ((y1 - y0) * p) / parts, u1 = x0 + ((x1 - x0) * (p + 1)) / parts, v1 = y0 + ((y1 - y0) * (p + 1)) / parts, r = CHECK.nearM;
        for (let cx = Math.floor((Math.min(u0, u1) - r) / CELL); cx <= Math.floor((Math.max(u0, u1) + r) / CELL); cx++)
          for (let cy = Math.floor((Math.min(v0, v1) - r) / CELL); cy <= Math.floor((Math.max(v0, v1) + r) / CELL); cy++) cells.add(key(cx, cy));
      }
      for (const c of cells) { const list = grid.get(c); if (list) list.push(id); else grid.set(c, [id]); }
    }
  });
  const best = new Float64Array(targets.length).fill(Infinity), dot = new Float64Array(targets.length), touched: number[] = [];
  for (let i = 0; i < t.n; i++) {
    const px = t.x[i]!, py = t.y[i]!, list = grid.get(key(Math.floor(px / CELL), Math.floor(py / CELL)));
    if (!list) continue;
    for (const s of list) {
      const dx = bx[s]! - ax[s]!, dy = by[s]! - ay[s]!, l2 = dx * dx + dy * dy, f = Math.max(0, Math.min(1, ((px - ax[s]!) * dx + (py - ay[s]!) * dy) / l2));
      const d = Math.hypot(px - ax[s]! - f * dx, py - ay[s]! - f * dy), k = owner[s]!;
      if (d > CHECK.nearM || d >= best[k]!) continue;
      if (best[k] === Infinity) touched.push(k);
      best[k] = d; dot[k] = (t.hx[i]! * dx + t.hy[i]! * dy) / Math.sqrt(l2);
    }
    for (const k of touched) { hits[k]!.push({ i, d: best[k]!, dot: dot[k]!, in: false }); best[k] = Infinity; }
    touched.length = 0;
  }
  targets.forEach((g, k) => { if (g.area) hits[k] = withInside(t, g.area, hits[k]!); });
  return hits;
}
function withInside(t: Track, area: Polygon | MultiPolygon, edge: Hit[]): Hit[] {
  const pts = area.type === "Polygon" ? area.coordinates.flat() : area.coordinates.flat(2);
  const w = Math.min(...pts.map((p) => p[0]!)), e = Math.max(...pts.map((p) => p[0]!)), s = Math.min(...pts.map((p) => p[1]!)), n = Math.max(...pts.map((p) => p[1]!));
  const byIndex = new Map(edge.map((h) => [h.i, h]));
  for (let i = 0; i < t.n; i++) {
    const x = t.lng[i]!, y = t.lat[i]!;
    if (x < w || x > e || y < s || y > n || !inside([x, y], area)) continue;
    const h = byIndex.get(i); if (h) h.in = true; else byIndex.set(i, { i, d: 0, dot: 0, in: true });
  }
  return [...byIndex.values()].sort((a, b) => a.i - b.i);
}

/** 切成一次一次的經過：離開後再回來、原地折返都分開算 */
function splitRuns(t: Track, hits: Hit[]): Hit[][] {
  const runs: Hit[][] = [];
  let run: Hit[] = [];
  for (const h of hits) {
    const last = run.at(-1);
    if (last && (t.piece[h.i] !== t.piece[last.i] || t.dist[h.i]! - t.dist[last.i]! > CHECK.joinM + CHECK.stepM)) { runs.push(run); run = []; }
    run.push(h);
  }
  if (run.length) runs.push(run);
  return runs.flatMap((r) => splitTurns(t, r));
}
function splitTurns(t: Track, run: Hit[]): Hit[][] {
  const out: Hit[][] = [], need = Math.ceil(CHECK.alongM / CHECK.stepM);
  let begin = 0, sign = 0, lastSame = 0, flipAt = -1, flipped = 0;
  run.forEach((h, j) => {
    if (h.in && !h.dot || Math.abs(h.dot) < COS) return;
    const s = Math.sign(h.dot);
    if (!sign || s === sign) { sign = s; lastSame = j; flipped = 0; return; }
    if (!flipped++) flipAt = j;
    if (flipped < need) return;
    // 封路線本身的畫線方向可能相反，要路線真的掉頭才算折返
    const a = run[lastSame]!.i, b = h.i;
    if (t.hx[a]! * t.hx[b]! + t.hy[a]! * t.hy[b]! < -0.5) { out.push(run.slice(begin, flipAt)); begin = flipAt; }
    sign = s; lastSame = j; flipped = 0;
  });
  out.push(run.slice(begin));
  return out;
}

type Place = { kind: Kind; fromM: number; toM: number; gap: number; edge: boolean };
/** 判斷是沿著騎、橫越、平行、擦過，還是進入管制區。回傳 null 代表確定不受影響。 */
function place(t: Track, g: Target, run: Hit[]): Place | null {
  const span = (keep: (h: Hit) => boolean) => { const k = run.filter(keep), u = k.length ? k : run; return { fromM: t.dist[u[0]!.i]!, toM: t.dist[u.at(-1)!.i]! }; };
  const aligned = (h: Hit) => Math.abs(h.dot) >= COS;
  const stretch = (max: number) => { // 方向相近且夠近的最長連續距離
    let from = -1, best = 0;
    for (const h of run) { if (h.d <= max && aligned(h)) { if (from < 0) from = t.dist[h.i]!; best = Math.max(best, t.dist[h.i]! - from); } else from = -1; }
    return best;
  };
  const gap = run.reduce((n, h) => n + h.d, 0) / run.length;
  if (g.area) {
    if (run.some((h) => h.in)) return { kind: "area", ...span((h) => h.in), gap: 0, edge: false };
    return stretch(CHECK.nearM) >= CHECK.alongM ? { kind: "area", ...span(() => true), gap, edge: true } : null;
  }
  const close = (h: Hit) => h.d <= CHECK.sameRoadM;
  if (stretch(CHECK.sameRoadM) >= Math.min(CHECK.alongM, g.length * 0.6)) {
    const way = g.segment.direction, forward = run.filter((h) => close(h) && aligned(h)).reduce((n, h) => n + Math.sign(h.dot), 0) > 0;
    if ((way === "forward" && !forward) || (way === "backward" && forward)) return null; // 只封另一個方向
    return { kind: "along", ...span(close), gap, edge: false };
  }
  if (run.some((h) => h.d <= CHECK.touchM)) return { kind: "crossing", ...span(close), gap, edge: false };
  return { kind: stretch(CHECK.nearM) >= CHECK.alongM ? "parallel" : "near", ...span(() => true), gap, edge: false };
}

/** 無法確定的地方，寫成使用者看得懂的理由 */
function doubts({ closure: c, segment: s }: Target, p: Place): string[] {
  const r: string[] = [], severity = s.severity ?? c.severity, access = s.bicycleAccess ?? c.bicycleAccess;
  if (p.edge) r.push("路線沿著管制區邊緣，沒有明確進入");
  if (p.kind === "parallel") r.push(`路線和封路平行，中間約隔 ${Math.round(p.gap)} 公尺，可能是旁邊另一條路`);
  if (p.kind === "near") r.push("路線只從封路旁邊經過");
  if (s.level === "unknown") r.push("公告沒有說明封閉的是橋上、橋下還是平面道路");
  else if (p.kind === "crossing" && s.level !== "ground") r.push({ bridge: "封閉的是橋，你可能從橋下穿過", elevated: "封閉的是高架道路，你可能從下方穿過", tunnel: "封閉的是隧道，你可能從上方經過", riverside: "封閉的是河濱車道，你可能從橋上或堤防上經過" }[s.level]);
  else if (p.kind === "along" && (s.level === "elevated" || s.level === "tunnel")) r.push(s.level === "elevated" ? "封閉的是高架道路，你可能走下方的平面道路" : "封閉的是隧道，你可能走上方的道路");
  if (c.status === "estimated") r.push(c.basis === "organizer" ? "主辦單位公布，尚無政府公告" : "依賽事路線推測，尚未正式公告");
  if (c.verification === "unverified") r.push("這筆封路尚未審核");
  if (c.conditional) r.push(`${c.conditional}才封閉，出發前請先查當天的公告`);
  else if (access === "unknown" && c.verification !== "live") r.push(c.status === "estimated" ? "還沒公告自行車能否通行" : "公告沒寫自行車能否通行，建議改道");
  if (access === "open") r.push("公告說自行車可以通行，但現場可能有管制");
  if (s.direction === "unknown" && severity !== "full" && p.kind === "along") r.push("公告沒有說明封閉哪個方向");
  return r;
}

const RANK: Record<Result, number> = { hit: 2, confirm: 1, clear: 0 };
/** 沿著一筆封路騎時，同一筆的其他路段常在路口或隔壁車道重複出現，不用再列一次 */
function dropEchoes(all: Encounter[]): Encounter[] {
  const main = all.filter((e) => e.kind === "along");
  return all.filter((e) => e.kind === "along" || e.kind === "area" || !main.some((m) => m.closureId === e.closureId && RANK[m.result] >= RANK[e.result] && m.fromM - CHECK.joinM <= e.fromM && m.toM + CHECK.joinM >= e.toM));
}

export type Group = { closureId: string; result: Result; fromM: number; toM: number; passFrom: number; passTo: number; items: Encounter[]; /** 整組共通的理由 */ reasons: string[] };
/** 一場賽事常切成十幾個路段。連續經過同一筆封路時合成一組，組內仍保留每一段的里程和時段。 */
export function groupEncounters(all: Encounter[]): Group[] {
  const groups: Group[] = [];
  for (const e of all) {
    const g = groups.findLast((x) => x.closureId === e.closureId && x.result === e.result && e.fromM - x.toM < CHECK.groupM);
    if (g) { g.items.push(e); g.toM = Math.max(g.toM, e.toM); g.passTo = Math.max(g.passTo, e.passTo); } else groups.push({ closureId: e.closureId, result: e.result, fromM: e.fromM, toM: e.toM, passFrom: e.passFrom, passTo: e.passTo, items: [e], reasons: [] });
  }
  for (const g of groups) {
    // 已經明確經過這筆封路時，「剛好在旁邊」的短片段只是雜訊
    const weak = (e: Encounter) => e.kind === "near" || (e.kind === "parallel" && e.toM - e.fromM < CHECK.shortParallelM), solid = g.items.filter((e) => !weak(e));
    if (solid.length) { g.items = solid; g.fromM = solid[0]!.fromM; g.toM = Math.max(...solid.map((e) => e.toM)); g.passFrom = solid[0]!.passFrom; g.passTo = Math.max(...solid.map((e) => e.passTo)); }
    g.reasons = g.items[0]!.reasons.filter((r) => g.items.every((e) => e.reasons.includes(r)));
  }
  return groups.sort((a, b) => a.fromM - b.fromM);
}

/** 路線經過哪些縣市、各多長，以及哪幾段不在任何縣市內。at 傳進來是為了不讓這個檔案帶著 259 KB 的界線 */
export function along(t: Track, at: (p: LngLat) => CountyCode | null): { counties: { code: CountyCode; meters: number }[]; outside: { fromM: number; toM: number }[] } {
  const spans: { code: CountyCode | null; fromM: number; toM: number }[] = [], total = new Map<CountyCode, number>();
  let last: CountyCode | null = null, prev = 0;
  for (let i = 0; i < t.n; i = i === t.n - 1 ? t.n : Math.min(i + 10, t.n - 1)) {
    const code = at([t.lng[i]!, t.lat[i]!]), m = t.dist[i]!, s = spans.at(-1);
    if (i && last) total.set(last, (total.get(last) ?? 0) + m - prev);
    if (code && !total.has(code)) total.set(code, 0);
    if (s) s.toM = m;
    if (s?.code !== code || !s) spans.push({ code, fromM: m, toM: m });
    last = code; prev = m;
  }
  // 兩段超出之間只短暫回到範圍內時合併
  const merged: { fromM: number; toM: number }[] = [];
  for (const s of spans) if (!s.code) { const l = merged.at(-1); if (l && s.fromM - l.toM < CHECK.outsideMinM) l.toM = s.toM; else merged.push({ fromM: s.fromM, toM: s.toM }); }
  return { counties: [...total].filter(([c, m]) => COUNTY_CODES.includes(c) && (m >= 100 || total.size === 1)).map(([code, meters]) => ({ code, meters })), outside: merged.filter((s) => s.toM - s.fromM >= Math.min(CHECK.outsideMinM, t.totalM)) };
}
