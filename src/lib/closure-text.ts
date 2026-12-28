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
/** day 為 null 代表看的是一段期間，時段要寫日期 */
export function closureWhen(item: ActiveClosure, day: string | null): string {
  const c = item.closure, all = distinctWindows(item), text = (w: Window) => windowIn(item, day, w);
  return all.length === 1 ? text(all[0]!) : c.daily ? all.map(text).join("、").replaceAll("、每天 ", "、") : day === null ? `${datedWindow({ start: all[0]!.start, end: all.reduce((m, w) => (ms(w.end) > ms(m) ? w.end : m), all[0]!.end) })}，共 ${all.length} 個時段` : `${all.length} 個時段，各路段不同`;
}
export const closureNames = (item: ActiveClosure) => uniq(item.segments.map((s) => s.segment.name));
export const closureWhere = (item: ActiveClosure) => { const n = closureNames(item); return `路段：${n.slice(0, 3).join("、")}${n.length > 3 ? ` 等 ${n.length} 段` : ""}`; };

/** 首頁先顯示的一筆：只有文字，不帶座標 */
export type FirstItem = { id: string; title: string; styles: Style[]; status: string; when: string; where: string };
export function firstItem(item: ActiveClosure): FirstItem {
  const { styles, text } = closureStatus(item);
  return { id: item.closure.id, title: item.closure.title, styles, status: text, when: closureWhen(item, null), where: closureWhere(item) };
}
