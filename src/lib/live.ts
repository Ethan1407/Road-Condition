// 即時道路封閉：災防中心民生示警平台裡公路局發布的「道路封閉」。伺服器抓取並暫存，瀏覽器只讀整理好的結果。
import inside from "@turf/boolean-point-in-polygon";
import type { MultiPolygon } from "geojson";
import { z } from "zod";
import coverage from "./coverage.json" with { type: "json" };
import { LIVE, type Live, type LiveItem } from "./live-types.ts";
import { ms, toIso } from "./time.ts";

const CAP = "https://alerts.ncdr.nat.gov.tw/Capstorage/", COUNTY = /[\p{Script=Han}]{2}[縣市](?=\s|[\p{Script=Han}]|-|$)/u, OURS = /[臺台]北市|新北市|桃園市/, FAST = /台\s*(61|62|64|65|66|68)\s*[甲乙]?\s*線|國道/;

const one = z.object({ id: z.string().regex(/^[\w-]{5,120}$/), updated: z.string(), link: z.object({ "@href": z.string() }), summary: z.object({ "#text": z.string() }), category: z.object({ "@term": z.string() }), status: z.string(), msgType: z.string(), effective: z.string(), expires: z.string() });
const feed = z.object({ updated: z.string(), entry: z.union([z.array(z.unknown()), z.unknown()]).optional() });
/** 「2026/12/27 下午 05:00:07」→ ISO。上午 12 點是 0 點 */
export function twTime(s: string): string | null {
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s*(上午|下午)?\s*(\d{1,2}):(\d{2}):(\d{2})$/.exec(s.trim()); if (!m) return null; const p = (x: string | number) => String(x).padStart(2, "0"), h = m[4] ? (+m[5]! % 12) + (m[4] === "下午" ? 12 : 0) : +m[5]!;
  const t = ms(`${m[1]}-${p(m[2]!)}-${p(m[3]!)}T${p(h)}:${m[6]}:${m[7]}+08:00`); return Number.isNaN(t) ? null : toIso(t);
}
type Draft = Omit<LiveItem, "kind" | "point" | "end"> & { end: string; cap: string; ours: boolean };
/** 每處封閉只留最新一則；取消、過期、測試、外縣市和汽車專用道路不收。格式看不懂就丟出錯誤，不能當成沒有封閉 */
export function readFeed(raw: unknown, now: number, /** 連已結束和取消的也要，記錄用 */ past = false): { dataAt: string; items: Draft[] } {
  const f = feed.parse(raw), at = ms(f.updated); if (Number.isNaN(at) || now - at > LIVE.staleMs) throw new Error("資料過舊");
  const all = f.entry === undefined ? [] : Array.isArray(f.entry) ? f.entry : [f.entry], roads = all.filter((e) => (e as { category?: { "@term"?: unknown } })?.category?.["@term"] === "道路封閉").map((e) => one.parse(e)).filter((e) => e.status === "Actual");
  const latest = new Map<string, z.infer<typeof one>>(); for (const e of roads) { const k = /_(\d+)_\d+_\d{14}$/.exec(e.id)?.[1] ?? e.id, old = latest.get(k); if (!old || ms(e.updated) > ms(old.updated)) latest.set(k, e); }
  const items = [...latest].flatMap(([k, e]): Draft[] => {
    const cancel = e.msgType === "Cancel"; if (cancel && !past) return []; const start = twTime(e.effective), until = twTime(e.expires), end = cancel && until && ms(e.updated) < ms(until) ? toIso(ms(e.updated)) : until; if (!start || !end) throw new Error("時間格式改了");
    const text = e.summary["#text"].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(), [where, reason] = text.split(/。?受損狀況\/管制原因[:：]/), road = /台\s*\d+\s*[甲乙丙丁]?\s*線.*$/.exec(where!)?.[0].trim(), area = where!.replace(road ?? "", "").trim();
    if ((!past && ms(end) <= now) || ms(end) <= ms(start) || FAST.test(road ?? where!)) return []; const ours = OURS.test(area); if (!ours && COUNTY.test(area)) return [];
    return [{ id: `live-${k.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title: `${(road ?? where!).replace(/。$/, "").slice(0, 60)} 道路封閉`, area: area.slice(0, 40), reason: (reason ?? "").trim().slice(0, 300), start, end, updatedAt: toIso(ms(e.updated)), cap: e.link["@href"].startsWith(CAP) ? e.link["@href"] : "", ours }];
  });
  return { dataAt: toIso(at), items: items.sort((a, b) => ms(a.start) - ms(b.start)) };
}
/** 示警檔裡的代表點和封閉類型 */
export function readCap(xml: string): { point: [number, number] | null; kind: string } {
  const c = /<circle>\s*([\d.]+),([\d.]+)/.exec(xml), kind = /<valueName>RoadClose_type<\/valueName>\s*<value>([^<]{1,20})<\/value>/.exec(xml)?.[1]?.trim() ?? "", point: [number, number] | null = c ? [+c[2]!, +c[1]!] : null;
  return { kind, point: point && point[0] > 118 && point[0] < 123 && point[1] > 21 && point[1] < 27 ? point : null };
}

type Get = (url: string) => Promise<string>;
/** 不管多少人看，成功後 5 分鐘、失敗後 1 分鐘內都用同一份結果 */
export function shared(load: () => Promise<Live>, clock: () => number = Date.now) {
  let last: { until: number; value: Promise<Live> } | null = null;
  return (): Promise<Live> => { if (!last || clock() >= last.until) { const mine = { until: clock() + LIVE.keepMs, value: load() }; last = mine; void mine.value.then((l) => { if (l.state !== "ok") mine.until = clock() + LIVE.retryMs; }); } return last.value; };
}
/** 平均每 5 分鐘最多向來源要一次清單；示警檔不會變，抓過就留著 */
export function liveSource(get: Get, clock: () => number = Date.now, wait: (ms: number) => Promise<unknown> = (n) => new Promise((r) => setTimeout(r, n))) {
  const caps = new Map<string, ReturnType<typeof readCap>>();
  const load = async (): Promise<Live> => {
    try {
      // 來源偶爾會回不完整的內容，隔 3 秒再試一次
      const read = async () => readFeed(JSON.parse(await get(LIVE.feed)), clock()), { dataAt, items } = await read().catch(async () => { await wait(LIVE.gapMs); return read(); }), missing = items.filter((i) => i.cap && !caps.has(i.cap));
      // 位置是次要的：一次最多補 2 筆，其餘先只列在清單，下次再補
      for (const i of missing.slice(0, LIVE.details)) { try { await wait(LIVE.gapMs); caps.set(i.cap, readCap(await get(i.cap))); } catch { break; } }
      if (caps.size > 500) for (const k of [...caps.keys()].slice(0, 250)) caps.delete(k);
      return { state: "ok", dataAt, items: items.flatMap(({ cap, ours, ...i }) => { const c = caps.get(cap), near = !!c?.point && inside(c.point, coverage as MultiPolygon); return ours || near ? [{ ...i, kind: c?.kind ?? "", point: near ? c!.point : null }] : []; }) };
    } catch { return { state: "unavailable" }; }
  };
  return shared(load, clock);
}
