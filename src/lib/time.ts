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

/** 一定帶日期的時段文字，用在跨多天的清單 */
export const datedWindow = (w: Window) => { const d = isoDate(w.start); return `${shortDate(d)} ${windowText(w, d)}`; };

/** 以所選日期為準的時段文字；不在當天的端點會加上日期 */
export function windowText(w: Window, day: string): string {
  const t = (iso: string, isEnd: boolean) => {
    const local = toIso(ms(iso)), d = local.slice(0, 10), hm = local.slice(11, 16);
    if (d === day) return hm;
    if (isEnd && hm === "00:00" && addDays(day, 1) === d) return "24:00";
    return `${shortDate(d)} ${hm}`;
  };
  return `${t(w.start, false)}–${t(w.end, true)}`;
}
