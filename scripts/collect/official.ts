// 賽前比對：把機關公告對到近期活動，找出和已核准封路不同的地方。有差異才產生「更新」草稿。
import { toDraft, type DraftFile } from "../../src/lib/draft.ts";
import type { Closure, SportsEvent } from "../../src/lib/schema.ts";
import { addDays, isDate, ms } from "../../src/lib/time.ts";
import { gist, noticeDraft, type Notice, type NoticeSource } from "./notices.ts";
import { parseTimes } from "./pbs.ts";

export const AHEAD = 60, SOON = 14;
export type Check = { event: string; date: string; title: string; url: string; from: string; diffs: string[] };
type Ev = Pick<SportsEvent, "id" | "name" | "startDate" | "endDate"> & { venue: { city?: string } };

const tidy = (s: string) => { const t = s.normalize("NFKC").replaceAll("台", "臺").replace(/(新北|桃園|臺北)場|第.{1,5}屆|活動|年度?/g, ""), han = t.replace(/[^\p{Script=Han}]/gu, ""); return han.length >= 4 ? han : t.toLowerCase().replace(/[^\p{L}]/gu, ""); };
const grams = (s: string) => [...new Set([...s].slice(1).map((c, i) => s[i] + c))];
/** 公告標題含有多少活動名稱。名稱很短時要全部吻合，免得「臺北馬拉松」對到別場 */
export function nameHit(title: string, name: string): number {
  const g = grams(tidy(name)), t = tidy(title), n = g.filter((x) => t.includes(x)).length / Math.max(g.length, 1);
  return n >= (g.length <= 4 ? 1 : 0.65) && g.length >= 3 ? n : 0;
}
export function findEvent<T extends Ev>(n: Notice, events: T[], today: string): T | undefined {
  return events.filter((e) => (e.endDate ?? e.startDate) >= today && e.startDate <= addDays(today, AHEAD) && n.date <= (e.endDate ?? e.startDate) && n.date >= addDays(e.startDate, -90))
    .map((e) => ({ e, s: nameHit(n.title, e.name) })).filter((x) => x.s).sort((a, b) => b.s - a.s || a.e.startDate.localeCompare(b.e.startDate))[0]?.e;
}
export function datesIn(raw: string, base: string): string[] {
  const out = [...raw.normalize("NFKC").matchAll(/(?:(1\d\d)\s*年\s*)?(\d{1,2})\s*[月/]\s*(\d{1,2})(?!\d)/g)].map((m) => { const mm = m[2]!.padStart(2, "0"), dd = m[3]!.padStart(2, "0"); return m[1] ? `${+m[1] + 1911}-${mm}-${dd}` : [0, 1].map((k) => `${+base.slice(0, 4) + k}-${mm}-${dd}`).find((d) => isDate(d) && d >= addDays(base, -30)) ?? ""; });
  return [...new Set(out.filter(isDate))];
}
const ROAD = /[\p{Script=Han}]{2,4}?(?:大道|路|街|橋)/gu, NOISE = /用路人?|道路|公路|鐵路|馬路|網路|線路|沿路|高架路|各路|該路|競賽路|路[段口線人跑況面途程肩邊]|橋[下上頭端樑梁]|老街|\d+[時日分]|行駛|管制|封閉|禁止|實施|全線|市區|雙向|單向|[東南西北]往[東南西北]/g;
/** 公告裡被管制的路名；改道、公車的句子不算 */
export function roadsIn(body: string): string[] {
  const s = body.normalize("NFKC").split(/[。;；]/).filter((x) => /管制|封閉|禁止|路線|→/.test(x) && !/改道|改行|替代|繞行|公車/.test(x)).join("，").replace(NOISE, "，");
  return [...new Set(s.split(/[^\p{Script=Han}\d]|[至與及和由自沿經轉告於往改越區里起訖]/u).flatMap((p) => p.match(ROAD) ?? []).filter((r) => r.length >= 3))];
}
const md = (d: string) => `${+d.slice(5, 7)} 月 ${+d.slice(8, 10)} 日`, at = (t: string) => `${md(t)} ${t.slice(11, 16)}`;
export function diffs(n: Notice, body: string, e: Ev, c?: Closure): string[] {
  if (c?.sources.some((s) => s.url === n.url)) return []; // 已核准的資料就是依這則公告
  const out: string[] = [], all = gist(n.title, body), inTitle = datesIn(n.title, n.date), dates = inTitle.length ? inTitle : datesIn(all, n.date);
  if (dates.length && !dates.some((d) => d >= e.startDate && d <= (e.endDate ?? e.startDate))) out.push(`日期不同：公告是 ${dates.slice(0, 3).map(md).join("、")}，活動資料是 ${md(e.startDate)}`);
  if (!body) out.push("讀不到公告內文，請打開原公告");
  if (!c) return [...out, "有官方公告，但還沒有封路資料"];
  if (c.basis !== "government") out.push("已有政府公告，目前用的是主辦單位的資料");
  const t = parseTimes(all.split("\n")[1] ?? "", n.date), w = [...c.windows, ...c.segments.flatMap((s) => s.windows ?? [])];
  if ("windows" in t && w.length) { const a = t.windows[0]!.start, b = t.windows.at(-1)!.end, x = w.map((v) => v.start).sort()[0]!, y = w.map((v) => v.end).sort().at(-1)!; if (ms(a) !== ms(x) || ms(b) !== ms(y)) out.push(`時間不同：公告是 ${at(a)} 到 ${at(b)}，已核准的是 ${at(x)} 到 ${at(y)}`); }
  const have = [c.title, c.notes ?? "", ...c.segments.map((s) => s.name)].join(" ").normalize("NFKC").replaceAll("台", "臺"), miss = roadsIn(body).filter((r) => !have.includes(r.replaceAll("台", "臺")));
  if (miss.length) out.push(`公告提到、已核准的資料沒有：${miss.slice(0, 12).join("、")}`);
  return out;
}
/** 有已核准的封路：沿用原本的路線，標出不同處，核准後取代。沒有的話做一般草稿 */
export function updateDraft(n: Notice, body: string, s: NoticeSource, e: Ev, d: string[], today: string, fetchedAt: string, o: { approvedEvent: boolean; closure?: Closure }): DraftFile | null {
  const base = noticeDraft(n, body, s, today, fetchedAt); if ("skip" in base) return null;
  const eventId = o.approvedEvent ? { eventId: e.id } : {}, issues = d.map((x) => x.slice(0, 300));
  if (!o.closure) return { ...base, issues: [`對到活動「${e.name.slice(0, 60)}」（${e.startDate}）`, ...issues, ...base.issues], closure: { ...base.closure, ...eventId, category: "race" } };
  const old = toDraft(o.closure).closure, moved = d.some((x) => x.startsWith("日期不同")), windows = base.closure.windows.length ? base.closure.windows : moved ? [] : old.windows;
  return { excerpt: base.excerpt, issues: [`「${old.title.slice(0, 60)}」的更新，路線先沿用原本的`, ...issues, "請對照原公告"], closure: { ...old, ...eventId, id: base.closure.id, windows, segments: moved ? old.segments.map(({ windows: w, ...x }) => { void w; return x; }) : old.segments, status: "confirmed", basis: "government", sources: [...base.closure.sources, ...old.sources], supersedes: [o.closure.id] } };
}
/** 兩週內要比賽、還沒看到官方公告的活動 */
export function waiting<T extends Ev>(events: T[], found: ReadonlySet<string>, today: string): { id: string; name: string; date: string }[] {
  return events.filter((e) => e.startDate >= today && e.startDate <= addDays(today, SOON) && !found.has(e.id)).map((e) => ({ id: e.id, name: e.name, date: e.startDate })).sort((a, b) => a.date.localeCompare(b.date));
}
