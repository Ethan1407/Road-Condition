// 封路清單上的摘要文字。瀏覽器的清單和建置時放進首頁的前幾筆共用
import { distinctWindows, STATUS_TEXT, type ActiveClosure, type Style } from "./closures.ts";
import { datedWindow, isoDate, ms, windowText, type Window } from "./time.ts";

const ORDER: Style[] = ["live", "full", "partial", "estimated"];
export const uniq = <T,>(a: T[]) => [...new Set(a)];

export function closureStatus(item: ActiveClosure): { styles: Style[]; text: string } {
  const styles = uniq(item.segments.map((s) => s.style)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return { styles, text: styles.includes("full") && styles.includes("partial") ? "已公告，部分路段全線封閉" : STATUS_TEXT(item.closure, styles[0]!) };
}
export function windowIn(item: ActiveClosure, day: string | null, w: Window): string {
  const c = item.closure;
  const daily = (w: Window) => !!c.daily && !c.windows.some((x) => x.start === w.start && x.end === w.end) && !c.segments.some((s) => s.windows?.some((x) => x.start === w.start));
  return (day !== null ? windowText(w, day) : daily(w) ? `每天 ${windowText(w, isoDate(w.start))}` : datedWindow(w));
}
/** day 為 null 代表看的是一段期間，時段要寫日期。now 用來挑正在進行或最近的時段 */
export function closureWhen(item: ActiveClosure, day: string | null, now = 0): string {
  const c = item.closure, all = distinctWindows(item), text = (w: Window) => windowIn(item, day, w);
  if (all.length === 1) return text(all[0]!);
  if (c.daily) return all.map(text).join("、").replaceAll("、每天 ", "、");
  // 多個時段中間是開放的，不能寫成一整段：只寫正在進行或最近的一個
  const next = all.find((w) => ms(w.end) > now) ?? all[0]!;
  return `${text(next)}，另有 ${all.length - 1} 個時段`;
}
export const closureNames = (item: ActiveClosure) => uniq(item.segments.map((s) => s.segment.name));
export const closureWhere = (item: ActiveClosure) => { const n = closureNames(item); return `路段：${n.slice(0, 3).join("、")}${n.length > 3 ? ` 等 ${n.length} 段` : ""}`; };

/** 首頁先顯示的一筆：只有文字，不帶座標 */
export type FirstItem = { id: string; title: string; styles: Style[]; status: string; when: string; where: string };
export function firstItem(item: ActiveClosure): FirstItem {
  const { styles, text } = closureStatus(item);
  return { id: item.closure.id, title: item.closure.title, styles, status: text, when: closureWhen(item, null), where: closureWhere(item) };
}
