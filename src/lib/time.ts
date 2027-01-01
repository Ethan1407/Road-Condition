// 所有日期判斷固定用 Asia/Taipei（全年 +08:00，沒有日光節約），不看裝置或伺服器時區。
export type Window = { start: string; end: string };
const OFFSET = 8 * 3600_000, DAY = 86_400_000, WEEK = "日一二三四五六";
const pad = (n: number) => String(n).padStart(2, "0");

export const isDate = (s: string | null | undefined): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);
export const today = (now = Date.now()) => new Date(now + OFFSET).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
export const ms = (iso: string) => Date.parse(iso);
export const dayRange = (d: string): [number, number] => { const s = Date.parse(d + "T00:00:00+08:00"); return [s, s + DAY]; };
/** 當天第 minutes 分鐘的時刻 */
export const atMinutes = (d: string, minutes: number) => dayRange(d)[0] + minutes * 60_000;
export const toIso = (t: number) => new Date(t + OFFSET).toISOString().slice(0, 19) + "+08:00";
export const clock = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export const longDate = (d: string) => { const [y, m, n] = d.split("-").map(Number); return `${y}/${m}/${n}（${WEEK[weekday(d)]}）`; };
export const shortDate = (d: string) => { const [, m, n] = d.split("-").map(Number); return `${m}/${n}`; };
export const weekdayName = (d: string) => `週${WEEK[weekday(d)]}`;
export const isoDate = (iso: string) => today(ms(iso));

/** 拆成日期和時刻；半夜 12 點結束的算前一天 24:00 */
function parts(w: Window) {
  const s = toIso(ms(w.start)), e = toIso(ms(w.end)), midnight = e.slice(11, 16) === "00:00";
  return { from: s.slice(0, 10), start: s.slice(11, 16), to: midnight ? addDays(e.slice(0, 10), -1) : e.slice(0, 10), end: midnight ? "24:00" : e.slice(11, 16) };
}
/** 同一天寫一次日期，跨夜寫「到隔天」，跨多天兩邊都寫日期。day 是畫面上已經寫出來的日期，可以省略不重複 */
function text(w: Window, day: string | null): string {
  const { from, start, to, end } = parts(w), date = from === day ? "" : `${shortDate(from)} `;
  if (from === to) return date + (start === "00:00" && end === "24:00" ? "整天" : `${start}–${end}`);
  const year = to.slice(0, 4) !== from.slice(0, 4); // 開始和結束不同年，一定寫年份
  if (!year && to === addDays(from, 1) && end <= start && day !== to) return `${date}${start} 到隔天 ${end}`;
  const full = (d: string) => (year ? `${d.slice(0, 4)}/` : "") + shortDate(d);
  return `${full(from)} ${start} 到 ${full(to)} ${end}`;
}
/** 一定帶日期的時段文字，用在跨多天的清單 */
export const datedWindow = (w: Window) => text(w, null);

/** 以所選日期為準的時段文字；不在當天的端點會加上日期 */
export function windowText(w: Window, day: string): string {
  const [s, e] = dayRange(day), { from, to, end } = parts(w);
  // 已經開始、這天整天都封的，只要知道封到哪一天
  if (from !== to && ms(w.start) <= s && ms(w.end) >= e) return `整天封閉，到 ${from.slice(0, 4) !== to.slice(0, 4) ? `${to.slice(0, 4)}/` : ""}${shortDate(to)}${end === "24:00" ? "" : ` ${end}`}`;
  return text(w, day);
}
