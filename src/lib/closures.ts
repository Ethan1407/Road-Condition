import type { Closure, Daily, Segment } from "./schema.ts";
import { addDays, atMinutes, dayRange, ms, toIso, weekday, type Window } from "./time.ts";

export const CATEGORY = { race: "賽事", event: "大型活動", riverside: "河濱", roadwork: "道路施工", mountain: "山區道路", floodgate: "水門" } as const;
export type Category = keyof typeof CATEGORY;
export const isCategory = (s: string): s is Category => Object.hasOwn(CATEGORY, s);

type Timed = { windows?: Window[]; daily?: Daily };
/** 路段有自己的時間就用自己的，不混用整筆的 */
export const timing = (c: { windows: Window[]; daily?: Daily }, s: Timed): { windows: Window[]; daily: Daily | undefined } => (s.windows || s.daily ? { windows: s.windows ?? [], daily: s.daily } : { windows: c.windows, daily: c.daily });
/** 一筆封路的所有時段和重複規則，不分路段 */
export const allTimes = (c: { windows: Window[]; daily?: Daily; segments: Timed[] }) => ({ windows: [...c.windows, ...c.segments.flatMap((s) => s.windows ?? [])], rules: [c.daily, ...c.segments.map((s) => s.daily)].filter((d) => d !== undefined) });
export const recursOn = (r: Daily, day: string): boolean => day >= r.from && (!r.until || day <= r.until) && !r.except?.includes(day) && (!r.weekdays || r.weekdays.includes(weekday(day)) || !!r.extra?.includes(day));
export const ruleWindows = (r: Daily, day: string): Window[] => (recursOn(r, day) ? r.closed.map((w) => ({ start: toIso(at(day, w.start)), end: toIso(at(day, w.end)) })) : []);
/** 規則從 day 起（含當天）最近的一天；到 until 還沒有就是 null */
export function nextDay(r: Daily, day: string, until: string): string | null {
  const last = r.until && r.until < until ? r.until : until;
  for (let d = r.from > day ? r.from : day, n = 0; d <= last && n < 800; d = addDays(d, 1), n++) if (recursOn(r, d)) return d;
  return null;
}
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0], DAY_NAME = "日一二三四五六";
/** 「每天」「每週六、日和指定日期」 */
export function ruleText(r: Daily): string {
  if (!r.weekdays || r.weekdays.length === 7) return "每天";
  const d = DAY_ORDER.filter((x) => r.weekdays!.includes(x)), run = d.length > 2 && d.every((x, i) => !i || DAY_ORDER.indexOf(x) === DAY_ORDER.indexOf(d[i - 1]!) + 1);
  return `每週${run ? `${DAY_NAME[d[0]!]}到${DAY_NAME[d.at(-1)!]}` : d.map((x) => DAY_NAME[x]).join("、")}${r.extra ? "和指定假日" : ""}`;
}

/** 封路在某天的時段。重複的管制在這裡才展開。 */
export function windowsOn(c: Closure, seg: Segment, day: string): Window[] {
  const [s, e] = dayRange(day), t = timing(c, seg);
  const list: Window[] = [...t.windows, ...(t.daily ? ruleWindows(t.daily, day) : [])];
  return list.filter((w) => ms(w.start) < e && ms(w.end) > s).sort((a, b) => ms(a.start) - ms(b.start));
}
const at = (day: string, t: string) => { const [h, m] = t.split(":").map(Number); return atMinutes(day, h! * 60 + m!); };

export type ActiveSegment = { index: number; segment: Segment; windows: Window[]; severity: Closure["severity"]; bicycleAccess: Closure["bicycleAccess"] };
export type ActiveClosure = { closure: Closure; segments: ActiveSegment[] };

function collect(closures: Closure[], categories: Category[], windowsFor: (c: Closure, s: Segment) => Window[]): ActiveClosure[] {
  const replaced = new Set(closures.filter((c) => c.status !== "cancelled").flatMap((c) => c.supersedes ?? []));
  const out: ActiveClosure[] = [];
  for (const closure of closures) {
    if (closure.status === "cancelled" || replaced.has(closure.id)) continue;
    if (categories.length && !categories.includes(closure.category)) continue;
    const segments = closure.segments.flatMap((segment, index) => {
      const windows = windowsFor(closure, segment), severity = segment.severity ?? closure.severity;
      return windows.length ? [{ index, segment, windows, severity, bicycleAccess: segment.bicycleAccess ?? closure.bicycleAccess }] : [];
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
/** 從 now（看今天以外的日期時是那天零時）到 to 當天結束，還沒結束的封路。重複的管制只取最近一天的時段，畫面上寫「每天」或「每週六、日」。 */
export function activeBetween(closures: Closure[], now: number, to: string, categories: Category[] = []): ActiveClosure[] {
  const end = dayRange(to)[1], today = toIso(now).slice(0, 10);
  return collect(closures, categories, (c, s) => {
    const t = timing(c, s), list = t.windows.filter((w) => ms(w.start) < end && ms(w.end) > now);
    // 今天的已經結束就找下一個符合的日子
    for (let d = t.daily ? nextDay(t.daily, today, to) : null; d; d = nextDay(t.daily!, addDays(d, 1), to)) {
      const day = ruleWindows(t.daily!, d);
      if (day.some((w) => ms(w.end) > now)) { list.push(...day); break; }
    }
    return list.sort((a, b) => ms(a.start) - ms(b.start));
  });
}

/** 還沒結束的封路，包含還沒開始的 */
export const unfinished = (closures: Closure[], now: number): Closure[] => closures.filter((c) => { const t = allTimes(c); return c.status !== "cancelled" && (t.windows.some((w) => ms(w.end) > now) || t.rules.some((r) => !r.until || ms(`${r.until}T24:00:00+08:00`) > now)); });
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
  const { windows, rules } = allTimes(c);
  for (const w of windows) add(toIso(ms(w.start)).slice(0, 10), toIso(ms(w.end) - 1).slice(0, 10));
  for (const r of rules) if (r.until) add(r.from, r.until);
  return { months: [...months].sort(), openFrom: rules.filter((r) => !r.until).map((r) => r.from.slice(0, 7)).sort()[0] ?? null };
}

/** 這段月份裡有沒有這筆封路 */
export function inMonths(c: Closure, from: string, to: string): boolean { const m = monthsOf(c); return (m.openFrom !== null && m.openFrom <= to) || m.months.some((x) => x >= from && x <= to); }

type Basis = Pick<Closure, "status" | "basis" | "verification" | "conditional">;
/** 清單收合時的公告狀態。不寫管制程度，才不會和前面的「不能騎」互相矛盾 */
export const statusText = (c: Basis): string => (c.verification === "live" ? "即時" : c.verification === "unverified" ? "未確認" : c.status !== "estimated" ? "已公告" : c.basis === "organizer" ? "主辦單位公布" : "依路線推測");
/** 展開後的完整說法 */
export const statusDetail = (c: Basis): string => (c.verification === "live" ? "即時資料，未經人工確認" : c.verification === "unverified" ? "未確認，這裡還沒審核。" : "") + (c.verification === "live" ? "" : c.status !== "estimated" ? "政府已公告" : c.basis === "organizer" ? "主辦單位公布，尚無政府公告" : "依賽事路線推測，尚未正式公告");
export const ACCESS_TEXT = { closed: "不能騎", walk: "只能牽行", open: "可以騎", unknown: "公告沒寫" } as const;
export type Access = keyof typeof ACCESS_TEXT;
/** 推測的封路還沒有公告，不能說「公告沒寫」 */
export const accessText = (c: Pick<Closure, "status" | "conditional">, a: Access): string => (c.conditional ? "看路況" : a === "unknown" && c.status === "estimated" ? "還沒公告" : ACCESS_TEXT[a]);
/** 不知道能不能騎時的說明 */
export const unknownNote = (c: Basis): string => (c.verification === "live" ? LIVE_NOTE : c.conditional ? `${c.conditional}才封閉，不是每天都封。出發前請先查當天的公告。` : c.status !== "estimated" ? "公告沒寫自行車能否通行，建議改道。" : c.basis === "organizer" ? "主辦單位公布了封路，但沒寫自行車能否通行。政府正式公告後會更新。" : "目前只有賽事路線，正式管制公布後會更新。");
export const cannotRide = (a: Access) => a === "closed" || a === "walk";
/** 即時封閉沒寫自行車規定，但道路全線封閉，排序時和不能騎同一級 */
export const LIVE_NOTE = "道路全線封閉，請勿前往。";
const shut = (c: Closure, a: Access) => c.verification === "live" || cannotRide(a);
/** 清單最先寫出的結論。各路段不同時，以不能騎的為準，part 是 true */
export type Verdict = { kind: Access; text: string; part: boolean };
export function verdict(a: ActiveClosure): Verdict {
  const all = new Set(a.segments.map((s) => s.bicycleAccess)), kind: Access = all.has("closed") ? "closed" : all.has("walk") ? "walk" : all.has("unknown") ? "unknown" : "open", part = all.size > 1;
  return { kind, text: (part ? "部分路段" : "") + accessText(a.closure, kind), part };
}

export type Tier = "now" | "later" | "unclear" | "other" | "over";
const TIERS: Tier[] = ["now", "later", "unclear", "other", "over"];
/** 車友看清單的順序。now 是現在時刻；看別天時傳 null，就不分「正在封」和「稍後」 */
export function tierOf(a: ActiveClosure, now: number | null): Tier {
  const kind = verdict(a).kind, bad = a.segments.filter((s) => shut(a.closure, s.bicycleAccess));
  if (now === null) return bad.length ? "now" : kind === "unknown" ? "unclear" : "other";
  const on = (s: ActiveSegment) => s.windows.some((w) => ms(w.start) <= now && ms(w.end) > now), soon = (s: ActiveSegment) => s.windows.some((w) => ms(w.start) > now);
  if (bad.some(on)) return "now";
  if (bad.some(soon)) return "later";
  if (!a.segments.some((s) => on(s) || soon(s))) return "over";
  if (kind === "open") return "other";
  return a.segments.some(on) ? "unclear" : "later";
}
const LONG = 30 * 86_400_000;
/** 超過 30 天、又沒有寫明不能騎的管制，收合成一組 */
export function isLong(a: ActiveClosure): boolean {
  if (a.segments.some((s) => shut(a.closure, s.bicycleAccess))) return false;
  return spansLong(a.closure);
}
/** 依車友需要排序，並把長期管制分開 */
export function arrange(items: ActiveClosure[], now: number | null): { main: ActiveClosure[]; long: ActiveClosure[] } {
  const rank = new Map(items.map((i) => [i, TIERS.indexOf(tierOf(i, now)) * 2 + (shut(i.closure, verdict(i).kind) ? 0 : 1)])), sorted = [...items].sort((a, b) => rank.get(a)! - rank.get(b)!); // sort 是穩定的，同級維持時間順序
  return { main: sorted.filter((i) => !isLong(i)), long: sorted.filter(isLong) };
}
/** 省道、山區道路或河濱整條封閉：不管多久都要直接看得到 */
const mustShow = (a: ActiveClosure) => a.closure.verification === "live" || a.segments.some((s) => s.severity === "full" && (/^(riverside|mountain|floodgate)$/.test(a.closure.category) || /[台臺]\s*\d+/.test(a.closure.title + s.segment.name)));
/** 從第一天到最後一天超過 30 天，或沒有結束日 */
function spansLong(c: Closure): boolean {
  const { windows, rules } = allTimes(c); if (rules.some((r) => !r.until)) return true;
  const from = [...windows.map((w) => ms(w.start)), ...rules.map((r) => dayRange(r.from)[0])], to = [...windows.map((w) => ms(w.end)), ...rules.map((r) => dayRange(r.until!)[1])];
  return Math.max(...to) - Math.min(...from) > LONG;
}
export const SOON_DAYS = 7;
/** 看一段期間時：今天和未來 7 天的先列，之後的在後面，超過 30 天的長期管制收合 */
export function arrangeSpan(items: ActiveClosure[], now: number): { soon: ActiveClosure[]; rest: ActiveClosure[]; long: ActiveClosure[] } {
  const until = dayRange(addDays(toIso(now).slice(0, 10), SOON_DAYS))[1], isLongOne = (a: ActiveClosure) => !mustShow(a) && spansLong(a.closure), near = (a: ActiveClosure) => a.segments.some((s) => s.windows.some((w) => ms(w.start) < until));
  const { main, long } = arrange(items, null), all = [...main, ...long], short = all.filter((a) => !isLongOne(a));
  return { soon: short.filter(near), rest: short.filter((a) => !near(a)), long: all.filter(isLongOne) };
}
export const SEVERITY_TEXT = { full: "全線封閉", partial: "部分管制", unknown: "公告沒有說明" } as const;
