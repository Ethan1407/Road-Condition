// 即時道路封閉：災防中心民生示警平台裡公路局發布的「道路封閉」。伺服器抓取並暫存，瀏覽器只讀整理好的結果。
import { z } from "zod";
import { COUNTY_NAMES, countyCode, type CountyCode } from "./counties.ts";
import { countyAt } from "./county-at.ts";
import { LIVE, type Live, type LiveItem } from "./live-types.ts";
import { ms, toIso } from "./time.ts";

const CAP = "https://alerts.ncdr.nat.gov.tw/Capstorage/", FAST = /台\s*(61|62|64|65|66|68)\s*[甲乙]?\s*線|國道/;

const one = z.object({ id: z.string().regex(/^[\w-]{5,120}$/), updated: z.string(), link: z.object({ "@href": z.string() }), summary: z.object({ "#text": z.string() }), category: z.object({ "@term": z.string() }), status: z.string(), msgType: z.string(), effective: z.string(), expires: z.string() });
const feed = z.object({ updated: z.string(), entry: z.union([z.array(z.unknown()), z.unknown()]).optional() });
/** 「2026/12/27 下午 05:00:07」→ ISO。上午 12 點是 0 點 */
export function twTime(s: string): string | null {
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s*(上午|下午)?\s*(\d{1,2}):(\d{2}):(\d{2})$/.exec(s.trim()); if (!m) return null; const p = (x: string | number) => String(x).padStart(2, "0"), h = m[4] ? (+m[5]! % 12) + (m[4] === "下午" ? 12 : 0) : +m[5]!;
  const t = ms(`${m[1]}-${p(m[2]!)}-${p(m[3]!)}T${p(h)}:${m[6]}:${m[7]}+08:00`); return Number.isNaN(t) ? null : toIso(t);
}
/** 文字裡最先寫到的縣市 */
export function countyIn(text: string): CountyCode | null { const t = text.replaceAll("台", "臺"), at = COUNTY_NAMES.map((n) => [t.indexOf(n), n] as const).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]; return at ? countyCode(at[1])! : null; }
type Draft = Omit<LiveItem, "kind" | "point" | "end"> & { end: string; cap: string };
/** 每處封閉只留最新一則；取消、過期、測試和汽車專用道路不收。格式看不懂就丟出錯誤，不能當成沒有封閉 */
export function readFeed(raw: unknown, now: number, /** 連已結束和取消的也要，記錄用 */ past = false): { dataAt: string; items: Draft[] } {
  const f = feed.parse(raw), at = ms(f.updated); if (Number.isNaN(at) || now - at > LIVE.quietMs) throw new Error("資料過舊：超過 24 小時沒有任何示警");
  const all = f.entry === undefined ? [] : Array.isArray(f.entry) ? f.entry : [f.entry], roads = all.filter((e) => (e as { category?: { "@term"?: unknown } })?.category?.["@term"] === "道路封閉").map((e) => one.parse(e)).filter((e) => e.status === "Actual");
  const latest = new Map<string, z.infer<typeof one>>(); for (const e of roads) { const k = /_(\d+)_\d+_\d{14}$/.exec(e.id)?.[1] ?? e.id, old = latest.get(k); if (!old || ms(e.updated) > ms(old.updated)) latest.set(k, e); }
  const items = [...latest].flatMap(([k, e]): Draft[] => {
    const cancel = e.msgType === "Cancel"; if (cancel && !past) return []; const start = twTime(e.effective), until = twTime(e.expires), end = cancel && until && ms(e.updated) < ms(until) ? toIso(ms(e.updated)) : until; if (!start || !end) throw new Error("時間格式改了");
    const text = e.summary["#text"].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(), [where, reason] = text.split(/。?受損狀況\/管制原因[:：]/), road = /台\s*\d+\s*[甲乙丙丁]?\s*線.*$/.exec(where!)?.[0].trim(), area = where!.replace(road ?? "", "").trim();
    if ((!past && ms(end) <= now) || ms(end) <= ms(start) || FAST.test(road ?? where!)) return [];
    return [{ id: `live-${k.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title: `${(road ?? where!).replace(/。$/, "").slice(0, 60)} 道路封閉`, area: area.slice(0, 40), reason: (reason ?? "").trim().slice(0, 300), start, end, updatedAt: toIso(ms(e.updated)), cap: e.link["@href"].startsWith(CAP) ? e.link["@href"] : "", county: countyIn(area) }];
  });
  return { dataAt: toIso(at), items: items.sort((a, b) => ms(a.start) - ms(b.start)) };
}
/** 示警檔裡的代表點和封閉類型 */
export function readCap(xml: string): { point: [number, number] | null; kind: string } {
  const c = /<circle>\s*([\d.]+),([\d.]+)/.exec(xml), kind = /<valueName>RoadClose_type<\/valueName>\s*<value>([^<]{1,20})<\/value>/.exec(xml)?.[1]?.trim() ?? "", point: [number, number] | null = c ? [+c[2]!, +c[1]!] : null;
  return { kind, point: point && point[0] > 118 && point[0] < 123 && point[1] > 21 && point[1] < 27 ? point : null };
}

/** 失敗原因，只寫進伺服器紀錄 */
export function reason(e: unknown): string {
  if (!(e instanceof Error)) return "不明"; if (e.name === "TimeoutError" || e.name === "AbortError") return "逾時";
  return e instanceof SyntaxError ? "格式不是 JSON" : e instanceof z.ZodError ? `格式改了：${e.issues.slice(0, 3).map((i) => i.path.join(".") || "整份").join("、")}` : `${e.message}${e.cause instanceof Error ? `（${e.cause.message}）` : ""}`.slice(0, 200);
}
type Get = (url: string) => Promise<string>;
/** 不管多少人看，成功後 5 分鐘、失敗後 1 分鐘內都用同一份結果 */
export function shared(load: () => Promise<Live>, clock: () => number = Date.now) {
  let last: { until: number; value: Promise<Live> } | null = null;
  return (): Promise<Live> => { if (!last || clock() >= last.until) { const mine = { until: clock() + LIVE.keepMs, value: load() }; last = mine; void mine.value.then((l) => { if (l.state !== "ok") mine.until = clock() + LIVE.retryMs; }); } return last.value; };
}
/** 平均每 5 分鐘最多向來源要一次清單；示警檔不會變，抓過就留著 */
export function liveSource(get: Get, clock: () => number = Date.now, wait: (ms: number) => Promise<unknown> = (n) => new Promise((r) => setTimeout(r, n)), /** 把公里數換成路段，見 live-road.ts */ locate: (i: LiveItem) => Partial<LiveItem> = () => ({})) {
  const caps = new Map<string, ReturnType<typeof readCap>>();
  const load = async (): Promise<Live> => {
    try {
      // 來源偶爾會回不完整的內容，隔 3 秒再試一次
      const read = async () => { const raw = await get(LIVE.feed), at = clock(); return { ...readFeed(JSON.parse(raw), at), fetchedAt: toIso(at) }; }, { dataAt, fetchedAt, items } = await read().catch(async () => { await wait(LIVE.gapMs); return read(); }), missing = items.filter((i) => i.cap && !caps.has(i.cap));
      // 位置是次要的：一次最多補 2 筆，其餘先只列在清單，下次再補
      for (const i of missing.slice(0, LIVE.details)) { try { await wait(LIVE.gapMs); caps.set(i.cap, readCap(await get(i.cap))); } catch { break; } }
      if (caps.size > 500) for (const k of [...caps.keys()].slice(0, 250)) caps.delete(k);
      return { state: "ok", dataAt, fetchedAt, items: items.map(({ cap, ...i }) => { const c = caps.get(cap), at = c?.point ? countyAt(c.point, 300) : null; const item: LiveItem = { ...i, kind: c?.kind ?? "", point: at ? c!.point : null, county: i.county ?? at }; return { ...item, ...locate(item) }; }) };
    } catch (e) { console.error(`省道即時封閉抓取失敗：${reason(e)}`); return { state: "unavailable" }; }
  };
  return shared(load, clock);
}
