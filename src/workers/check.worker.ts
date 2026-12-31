// 解析 GPX 和比對封路都在這裡做，畫面才不會卡住。檔案內容只留在這個 Worker 的記憶體裡。
import { checkRoute, groupEncounters, prepare, uncovered, type CheckOptions, type Group, type Track } from "../lib/check.ts";
import coverage from "../lib/coverage.json";
import { GpxError, parseGpx, type LngLat } from "../lib/gpx.ts";
import type { MultiPolygon } from "geojson";
import type { Closure } from "../lib/schema.ts";

export type Span = { fromM: number; toM: number };
export type RouteInfo = { name: string | null; totalM: number; pieces: LngLat[][]; notices: string[]; gaps: { atM: number; meters: number }[]; outside: (Span & { line: LngLat[] })[] };
/** lines 和 items 一一對應，是每次經過在路線上的位置 */
export type GroupView = Group & { lines: LngLat[][] };
export type Request = { id: number; type: "load"; bytes: ArrayBuffer } | { id: number; type: "check"; closures: Closure[]; options: CheckOptions };
export type Reply = { id: number; error: string } | { id: number; route: RouteInfo } | { id: number; groups: GroupView[] };

let track: Track | null = null;
const point = (t: Track, i: number): LngLat => [t.lng[i]!, t.lat[i]!];
function slice(t: Track, s: Span): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < t.n; i++) if (t.dist[i]! >= s.fromM && t.dist[i]! <= s.toM) out.push(point(t, i));
  return out.length > 1 ? out : [...out, ...out];
}
function load(bytes: ArrayBuffer): RouteInfo {
  track = null;
  const r = parseGpx(new Uint8Array(bytes)), t = prepare(r.pieces), pieces: LngLat[][] = r.pieces.map(() => []), ends: number[] = [];
  for (let i = 0; i < t.n; i++) { pieces[t.piece[i]!]!.push(point(t, i)); ends[t.piece[i]!] = t.dist[i]!; }
  track = t;
  return { name: r.name, totalM: t.totalM, pieces, notices: r.notices, gaps: r.gaps.map((g) => ({ atM: ends[g.after]!, meters: g.meters })), outside: uncovered(t, coverage as MultiPolygon).map((s) => ({ ...s, line: slice(t, s) })) };
}
self.onmessage = ({ data: m }: MessageEvent<Request>) => {
  let reply: Reply;
  try {
    if (m.type === "load") reply = { id: m.id, route: load(m.bytes) };
    else { const t = track; if (!t) throw new GpxError("還沒有路線，請重新選擇檔案。"); reply = { id: m.id, groups: groupEncounters(checkRoute(t, m.closures, m.options)).map((g) => ({ ...g, lines: g.items.map((e) => slice(t, e)) })) }; }
  } catch (e) { reply = { id: m.id, error: e instanceof GpxError ? e.message : "檢查時發生錯誤，請重新選擇檔案。" }; }
  self.postMessage(reply);
};
