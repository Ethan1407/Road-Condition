import type { Closure, Segment } from "./schema.ts";
import { addDays, atMinutes, dayRange, ms, toIso, type Window } from "./time.ts";

export const CATEGORY = { race: "賽事", event: "大型活動", riverside: "河濱", roadwork: "道路施工", mountain: "山區道路", floodgate: "水門" } as const;
export type Category = keyof typeof CATEGORY;
export const isCategory = (s: string): s is Category => Object.hasOwn(CATEGORY, s);

/** 封路在某天的時段。沒有結束日的每日管制在這裡才展開。 */
export function windowsOn(c: Closure, seg: Segment, day: string): Window[] {
  const [s, e] = dayRange(day);
  const list: Window[] = [...(seg.windows ?? c.windows)];
  if (c.daily && !seg.windows && day >= c.daily.from && (!c.daily.until || day <= c.daily.until))
    for (const w of c.daily.closed) list.push({ start: toIso(at(day, w.start)), end: toIso(at(day, w.end)) });
  return list.filter((w) => ms(w.start) < e && ms(w.end) > s).sort((a, b) => ms(a.start) - ms(b.start));
}
const at = (day: string, t: string) => { const [h, m] = t.split(":").map(Number); return atMinutes(day, h! * 60 + m!); };

export type Style = "full" | "partial" | "estimated" | "live";
export type ActiveSegment = { index: number; segment: Segment; windows: Window[]; style: Style; severity: Closure["severity"]; bicycleAccess: Closure["bicycleAccess"] };
export type ActiveClosure = { closure: Closure; segments: ActiveSegment[] };

export function styleOf(c: Closure, severity: Closure["severity"]): Style {
  if (c.verification === "live") return "live";
  if (c.status === "estimated") return "estimated";
  return severity === "full" ? "full" : "partial";
}

function collect(closures: Closure[], categories: Category[], windowsFor: (c: Closure, s: Segment) => Window[]): ActiveClosure[] {
  const replaced = new Set(closures.filter((c) => c.status !== "cancelled").flatMap((c) => c.supersedes ?? []));
  const out: ActiveClosure[] = [];
  for (const closure of closures) {
    if (closure.status === "cancelled" || replaced.has(closure.id)) continue;
    if (categories.length && !categories.includes(closure.category)) continue;
    const segments = closure.segments.flatMap((segment, index) => {
      const windows = windowsFor(closure, segment), severity = segment.severity ?? closure.severity;
      return windows.length ? [{ index, segment, windows, severity, bicycleAccess: segment.bicycleAccess ?? closure.bicycleAccess, style: styleOf(closure, severity) }] : [];
    });
    if (segments.length) out.push({ closure, segments });
  }
  const first = (a: ActiveClosure) => Math.min(...a.segments.flatMap((s) => s.windows.map((w) => ms(w.start))));
  return out.sort((a, b) => first(a) - first(b));
}

/** 某天（或當天某一分鐘）有效的封路。minute = null 代表整天。 */
export function activeOn(closures: Closure[], day: string, minute: number | null = null, categories: Category[] = []): ActiveClosure[] {
  const t = minute === null ? null : atMinutes(day, minute);
  return collect(closures, categories, (c, s) => { const w = windowsOn(c, s, day); return t === null ? w : w.filter((x) => ms(x.start) <= t && ms(x.end) > t); });
}
export const RANGES = { week: ["接下來一週", 7], month: ["接下來一個月", 30], half: ["接下來半年", 183] } as const;
export type Range = keyof typeof RANGES;
export const isRange = (s: string | null): s is Range => !!s && Object.hasOwn(RANGES, s);
/** 從 now（看今天以外的日期時是那天零時）到 to 當天結束，還沒結束的封路。每日管制只取最近一天的時段，畫面上寫「每天」。 */
export function activeBetween(closures: Closure[], now: number, to: string, categories: Category[] = []): ActiveClosure[] {
  const end = dayRange(to)[1], today = toIso(now).slice(0, 10);
  return collect(closures, categories, (c, s) => {
    const list = (s.windows ?? c.windows).filter((w) => ms(w.start) < end && ms(w.end) > now);
    if (c.daily && !s.windows) for (let d = c.daily.from > today ? c.daily.from : today, n = 0; n < 2 && d <= to && (!c.daily.until || d <= c.daily.until); d = addDays(d, 1), n++) {
      const day = c.daily.closed.map((w) => ({ start: toIso(at(d, w.start)), end: toIso(at(d, w.end)) }));
      if (day.some((w) => ms(w.end) > now)) { list.push(...day); break; }
    }
    return list.sort((a, b) => ms(a.start) - ms(b.start));
  });
}

/** 去除重複後的時段 */
export function distinctWindows(a: ActiveClosure): Window[] {
  const seen = new Map<string, Window>();
  for (const s of a.segments) for (const w of s.windows) seen.set(w.start + w.end, w);
  return [...seen.values()].sort((x, y) => ms(x.start) - ms(y.start) || ms(x.end) - ms(y.end));
}

/** 這筆封路涵蓋哪些月份；沒有結束日的回傳起始月並標 openEnded，由每個月的檔案帶入。 */
export function monthsOf(c: Closure): { months: string[]; openFrom: string | null } {
  const months = new Set<string>();
  const add = (from: string, to: string) => { for (let d = from.slice(0, 7) + "-01"; d <= to; d = addDays(d, 32).slice(0, 7) + "-01") months.add(d.slice(0, 7)); };
  for (const w of [...c.windows, ...c.segments.flatMap((s) => s.windows ?? [])]) add(toIso(ms(w.start)).slice(0, 10), toIso(ms(w.end) - 1).slice(0, 10));
  if (c.daily?.until) add(c.daily.from, c.daily.until);
  return { months: [...months].sort(), openFrom: c.daily && !c.daily.until ? c.daily.from.slice(0, 7) : null };
}

export const STATUS_TEXT = (c: Closure, style: Style): string => {
  if (style === "live") return "即時資料，未經人工確認";
  if (style === "estimated") return c.basis === "organizer" ? "主辦單位公布，尚無政府公告" : "依賽事路線推測，尚未正式公告";
  return style === "full" ? "已公告，全線封閉" : "已公告，部分管制";
};
export const ACCESS_TEXT = { closed: "不能通行", open: "可以通行", unknown: "公告沒有說明能否通行" } as const;
export const SEVERITY_TEXT = { full: "全線封閉", partial: "部分管制", unknown: "公告沒有說明" } as const;
