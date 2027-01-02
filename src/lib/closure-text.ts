// 封路清單上的摘要文字。瀏覽器的清單和建置時放進首頁的前幾筆共用
import { distinctWindows, ruleText, statusText, timing, type ActiveClosure, type ActiveSegment, verdict, type Verdict } from "./closures.ts";
import { rideOf, type Ride } from "./ride.ts";
import { datedWindow, isoDate, ms, windowText, type Window } from "./time.ts";

export const uniq = <T,>(a: T[]) => [...new Set(a)];

export function windowIn(item: ActiveClosure, day: string | null, w: Window): string {
  if (day !== null) return windowText(w, day);
  const again = repeats(item, w); return again ? `${again} ${windowText(w, isoDate(w.start))}` : datedWindow(w);
}
/** 時段來自重複規則時回傳「每天」「每週六、日」，固定日期的回傳空字串 */
function repeats(item: ActiveClosure, w: Window): string {
  const same = (x: Window) => x.start === w.start && x.end === w.end;
  for (const s of item.segments) if (s.windows.some(same)) { const t = timing(item.closure, s.segment); if (t.windows.some(same)) return ""; if (t.daily) return ruleText(t.daily); }
  return "";
}
/** day 為 null 代表看的是一段期間，時段要寫日期。now 用來挑正在進行或最近的時段 */
export function closureWhen(item: ActiveClosure, day: string | null, now = 0): string { return timesOf(item, day, now) + (item.closure.reopenUnsure ? "，之後看路況決定是否開放" : ""); }
function timesOf(item: ActiveClosure, day: string | null, now: number): string {
  const all = distinctWindows(item), text = (w: Window) => windowIn(item, day, w);
  if (all.length === 1) return text(all[0]!);
  const again = repeats(item, all[0]!);
  if (again && all.every((w) => repeats(item, w) === again)) return joinRepeats(all.map(text), again);
  // 多個時段中間是開放的，不能寫成一整段。正在封閉的先寫，再來是還沒結束的，同樣時寫影響長度最長的
  const same = (x: Window, w: Window) => x.start === w.start && x.end === w.end, rows = all.map((w) => { const segs = item.segments.filter((s) => s.windows.some((x) => same(x, w))); return { w, segs, long: Math.round(segs.reduce((n, s) => n + metersOf(s), 0)), rank: ms(w.end) <= now ? 2 : ms(w.start) <= now ? 0 : 1 }; });
  rows.sort((a, b) => a.rank - b.rank || b.long - a.long || ms(a.w.start) - ms(b.w.start));
  if (rows.length > 2) return `${text(rows[0]!.w)}，另有 ${rows.length - 1} 個時段`;
  // 每一段的時間都一樣就不用寫路段名稱
  if (rows.every((r) => r.segs.length === item.segments.length)) return rows.map((r) => text(r.w)).join("、");
  return rows.map((r) => { const n = uniq(r.segs.map((s) => shortRoad(s.segment.name))); return `${text(r.w)} ${n[0]}${n.length > 1 ? "等" : ""}`; }).join("；");
}
/** 去掉括號裡的起訖點，只留路名 */
export const shortRoad = (name: string): string => name.replace(/[（(].*$/, "").split(/[，：]/)[0]!.trim() || name;
/** 路段大約多長（公尺），只用來比較哪一組影響最大 */
function metersOf(s: ActiveSegment): number {
  const g = s.segment.geometry, lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates.flat() : g.coordinates; let n = 0;
  for (const l of lines) for (let i = 1; i < l.length; i++) n += Math.hypot((l[i]![0] - l[i - 1]![0]) * 101_000, (l[i]![1] - l[i - 1]![1]) * 110_770);
  return n;
}
/** 看街道時路牌旁邊的小標籤：路名、時間；未確認的要寫出來。more 是同一處還有幾筆 */
export function roadTag(item: ActiveClosure, s: ActiveSegment, more: number, day: string | null, now = 0): string {
  const name = shortRoad(s.segment.name), next = s.windows.find((w) => ms(w.end) > now) ?? s.windows[0];
  const time = more ? `這裡有 ${more + 1} 筆封路` : next ? windowIn(item, day, next).replace("–", " 到 ") + (s.windows.length > 1 ? `，共 ${s.windows.length} 個時段` : "") : "";
  return [name.length > 14 ? `${name.slice(0, 13)}…` : name, time, item.closure.verification === "unverified" ? "未確認" : item.closure.verification === "live" ? "即時" : ""].filter(Boolean).join("\n");
}
/** 「每天 08:00–15:00、每天 14:00–18:00」重複的字只寫一次 */
export const joinRepeats = (texts: string[], again: string) => (again ? texts.join("、").replaceAll(`、${again} `, "、") : texts.join("、"));
export const segmentWhen = (item: ActiveClosure, day: string | null, windows: Window[]) => joinRepeats(windows.map((w) => windowIn(item, day, w)), day === null && windows[0] ? repeats(item, windows[0]) : "");
export const closureNames = (item: ActiveClosure) => uniq(item.segments.map((s) => s.segment.name));
export const closureWhere = (item: ActiveClosure) => { const n = closureNames(item); return `路段：${n.slice(0, 2).join("、")}${n.length > 2 ? ` 等 ${n.length} 段` : ""}`; };

/** 首頁先顯示的一筆：只有文字，不帶座標 */
export type FirstItem = { id: string; title: string; verdict: Verdict; ride: Ride; status: string; when: string; where: string };
export function firstItem(item: ActiveClosure): FirstItem {
  return { id: item.closure.id, title: item.closure.title, verdict: verdict(item), ride: rideOf(item), status: statusText(item.closure), when: closureWhen(item, null), where: closureWhere(item) };
}
