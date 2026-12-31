// 解析 GPX 和比對封路都在這裡做，畫面才不會卡住。檔案內容只留在這個 Worker 的記憶體裡。
import { along, compareStarts, findContacts, groupEncounters, prepare, timeContacts, type Cell, type CheckOptions, type Contact, type Group, type Track } from "../lib/check.ts";
import type { CountyCode } from "../lib/counties.ts";
import { countyAt } from "../lib/county-at.ts";
import { GpxError, parseGpx, type LngLat } from "../lib/gpx.ts";
import type { Closure } from "../lib/schema.ts";

export type Span = { fromM: number; toM: number };
export type RouteInfo = { name: string | null; totalM: number; pieces: LngLat[][]; notices: string[]; gaps: { atM: number; meters: number }[]; /** 經過的縣市，依出現順序 */ counties: { code: CountyCode; meters: number }[]; outside: (Span & { line: LngLat[] })[] };
/** lines 和 items 一一對應，是每次經過在路線上的位置 */
export type GroupView = Group & { lines: LngLat[][] };
/** key 代表 closures 的內容；同一份資料只做一次空間比對 */
type Data = { key: string; closures: Closure[] };
export type Request = { id: number; type: "load"; bytes: ArrayBuffer } | ({ id: number; type: "check"; options: CheckOptions } & Data) | ({ id: number; type: "compare"; starts: number[]; speedKmh: number } & Data);
export type Reply = { id: number; error: string } | { id: number; route: RouteInfo } | { id: number; groups: GroupView[] } | { id: number; table: Cell[] };

let track: Track | null = null, seen: { key: string; contacts: Contact[] }[] = [];
const point = (t: Track, i: number): LngLat => [t.lng[i]!, t.lat[i]!];
function slice(t: Track, s: Span): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < t.n; i++) if (t.dist[i]! >= s.fromM && t.dist[i]! <= s.toM) out.push(point(t, i));
  return out.length > 1 ? out : [...out, ...out];
}
function load(bytes: ArrayBuffer): RouteInfo {
  track = null; seen = [];
  const r = parseGpx(new Uint8Array(bytes)), t = prepare(r.pieces), pieces: LngLat[][] = r.pieces.map(() => []), ends: number[] = [];
  for (let i = 0; i < t.n; i++) { pieces[t.piece[i]!]!.push(point(t, i)); ends[t.piece[i]!] = t.dist[i]!; }
  track = t;
  const { counties, outside } = along(t, (p) => countyAt(p, 300));
  return { name: r.name, totalM: t.totalM, pieces, notices: r.notices, gaps: r.gaps.map((g) => ({ atM: ends[g.after]!, meters: g.meters })), counties, outside: outside.map((s) => ({ ...s, line: slice(t, s) })) };
}
function contactsOf(t: Track, { key, closures }: Data): Contact[] {
  let hit = seen.find((s) => s.key === key);
  if (!hit) { hit = { key, contacts: findContacts(t, closures) }; seen = [hit, ...seen].slice(0, 2); }
  return hit.contacts;
}
self.onmessage = ({ data: m }: MessageEvent<Request>) => {
  let reply: Reply;
  try {
    if (m.type === "load") reply = { id: m.id, route: load(m.bytes) };
    else {
      const t = track; if (!t) throw new GpxError("還沒有路線，請重新選擇檔案。"); const contacts = contactsOf(t, m);
      reply = m.type === "compare" ? { id: m.id, table: compareStarts(t, contacts, m.starts, m.speedKmh) } : { id: m.id, groups: groupEncounters(timeContacts(t, contacts, m.options)).map((g) => ({ ...g, lines: g.items.map((e) => slice(t, e)) })) };
    }
  } catch (e) { reply = { id: m.id, error: e instanceof GpxError ? e.message : "檢查時發生錯誤，請重新選擇檔案。" }; }
  self.postMessage(reply);
};
