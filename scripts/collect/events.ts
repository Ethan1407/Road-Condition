// 各賽事網站的解析。只取事實：名稱、日期、地點、距離、主辦、報名期間、連結。
import { HISTORY_START } from "../../src/lib/config.ts";
import { COUNTY_NAMES } from "../../src/lib/counties.ts";
import { addDays, isDate } from "../../src/lib/time.ts";
import type { SportsEvent } from "../../src/lib/schema.ts";
import { unzip, type Fetcher } from "./http.ts";

export type Raw = { source: string; page: string; name: string; startDate: string; endDate?: string; startTime?: string; place?: string; city?: string; distances: string[]; organizer?: string; opensAt?: string; closesAt?: string; closed?: boolean; url?: string; sport?: SportsEvent["sport"]; cancelled?: boolean; missing?: string };
export type Source = { id: string; name: string; enabled: boolean; /** 越大越可信：主辦或官方 3、報名網站 2、整理網站 1 */ trust: number; load: (f: Fetcher, today: string) => Promise<Raw[]> };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", "#8211": "–" };
export const text = (h: string) => h.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&(#?\w+);/g, (m, k: string) => ENT[k] ?? (/^#\d+$/.test(k) ? String.fromCodePoint(+k.slice(1)) : m)).normalize("NFKC").replace(/\s+/g, " ").trim();
const all = (h: string, re: RegExp) => [...h.matchAll(re)].map((m) => m[1]!);
const pad = (n: string | number) => String(n).padStart(2, "0"), ymd = (y: string | number, m: string | number, d: string | number) => `${y}-${pad(m)}-${pad(d)}`;
/** 只有月日時：從 base 起往後最近的一天 */
const upcoming = (m: string, d: string, base: string) => { const y = +base.slice(0, 4), a = ymd(y, m, d); return a >= base ? a : ymd(y + 1, m, d); };
export function cityOf(s: string): string | undefined {
  const t = s.replaceAll("台", "臺"); let best: [number, string] | undefined;
  for (const c of COUNTY_NAMES) { const i = t.indexOf(c); if (i >= 0 && (!best || i < best[0])) best = [i, c]; }
  return best?.[1] ?? (/屏東市/.test(t) ? "屏東縣" : /花蓮市/.test(t) ? "花蓮縣" : /臺東市/.test(t) ? "臺東縣" : /宜蘭市/.test(t) ? "宜蘭縣" : undefined);
}
/** 名稱裡有明確地名時補縣市；跨縣市或不確定的不猜 */
const PLACES: [RegExp, string][] = [[/陽明山|總統府|大佳河濱|臺北馬拉松|大臺北/, "臺北市"], [/太平山|環花東(?!.)/, "宜蘭縣"], [/花蓮|環花東/, "花蓮縣"], [/桃園|石門水庫/, "桃園市"], [/金門/, "金門縣"], [/紫南宮|日月潭/, "南投縣"], [/大鵬灣/, "屏東縣"], [/阿里山|梅山/, "嘉義縣"], [/社子島/, "臺北市"], [/臺南/, "臺南市"], [/高雄/, "高雄市"], [/臺中/, "臺中市"], [/新北/, "新北市"], [/馬祖|北竿|南竿/, "連江縣"], [/澎湖/, "澎湖縣"], [/宜蘭/, "宜蘭縣"], [/嘉義縣/, "嘉義縣"], [/臺東/, "臺東縣"]];
export const cityFromName = (s: string) => { const t = s.replaceAll("台", "臺"), hit = [...new Set(PLACES.filter(([r]) => r.test(t)).map((x) => x[1]))]; return hit.length === 1 ? hit[0] : undefined; };
export function sportOf(n: string): SportsEvent["sport"] {
  if (/鐵人|三鐵|二鐵|三項|IRON ?(MAN|KIDS)|triathlon|Challenge Taiwan|LAVA 玩賽/i.test(n)) return "triathlon";
  if (/自行車|單車|自由車|公路車|KOM|繞圈|武嶺|鐵馬|NeverStop|Ride|Bike|騎/i.test(n) && !/路跑|馬拉松/.test(n)) return "cycling";
  return /跑|馬拉松|馬$|RUN|越野|健走|接力/i.test(n) ? "running" : "other";
}
/** 去掉追蹤用的參數，其中 ouid 會指向個人帳號 */
const link = (u: string | undefined, base: string) => { if (!u) return undefined; try { const x = new URL(u.trim().replaceAll("&amp;", "&"), base); for (const k of [...x.searchParams.keys()]) if (/^(ouid|rtpof|sd|usp|fbclid|gclid|utm_.*)$/.test(k)) x.searchParams.delete(k); return /^https?:$/.test(x.protocol) ? x.href : undefined; } catch { return undefined; } };
/** 報名起訖只寫月日，依活動日期往回推年份 */
export function regPeriod(s: string, start: string): { opensAt?: string; closesAt?: string; closed?: boolean } {
  if (/已截止|已額滿/.test(s)) return { closed: true };
  const back = (m: string, d: string, limit: string) => { const y = +limit.slice(0, 4), a = ymd(y, m, d); return a <= limit ? a : ymd(y - 1, m, d); };
  const m = /(?:(\d{1,2})月(\d{1,2})日)?\s*~\s*(\d{1,2})月(\d{1,2})日/.exec(s); if (!m) return {};
  const close = back(m[3]!, m[4]!, start), open = m[1] && back(m[1], m[2]!, close); if (!isDate(close)) return {};
  // 截止日比開始日早（網站打錯）時推回去會差將近一年，不採用
  if (open && (!isDate(open) || Date.parse(close) - Date.parse(open) > 330 * 86_400_000)) return {};
  return { closesAt: `${close}T23:59:59+08:00`, ...(open ? { opensAt: `${open}T00:00:00+08:00` } : {}) };
}

export function parseTaipeiMarathon(h: string, today: string): Raw[] {
  const page = "http://www.taipeimarathon.org.tw/contest.aspx", at = h.indexOf('id="GridView1"'), base = addDays(today, -31);
  return at < 0 ? [] : h.slice(at).split(/<tr\b/).slice(1).flatMap((r) => {
    const td = r.split(/<td\b[^>]*>/).slice(1); if (td.length < 8) return [];
    const m = /(\d{1,2})\/(\d{1,2})\s*(?:\(?[一二三四五六日]\)?)?\s*(?:(\d{1,2}):(\d{2}))?/.exec(text(td[3]!)), name = text(td[1]!), place = text(td[4]!); if (!m || !name) return [];
    const startDate = upcoming(m[1]!, m[2]!, base); if (!isDate(startDate)) return [];
    return [{ source: "跑者廣場全國賽會", page, name, startDate, startTime: m[3] ? `${pad(m[3])}:${m[4]}` : undefined, place, city: cityOf(place), distances: all(td[5]!, /<button[^>]*>([\s\S]*?)<\/button>/g).map((d) => text(d).split(">").at(-1)!.trim()).filter(Boolean), organizer: text(td[6]!) || undefined, url: link(/href="([^"]*)"/i.exec(td[1]!)?.[1], page), ...regPeriod(text(td[7]!), startDate) }];
  });
}
export function parseSportsnet(h: string, year: number): Raw[] {
  const page = `https://www.sportsnet.org.tw/schedule.php?schedule_year=${year}`;
  return h.split(/<tr\b/).slice(1).flatMap((r) => {
    const td = r.split(/<td\b[^>]*>/).slice(1), i = td.findIndex((c) => /^\d{1,2}\/\d{1,2}/.test(text(c))); if (i < 1 || td.length < i + 4) return [];
    const m = /^(\d{1,2})\/(\d{1,2})(?:\s*~\s*(?:(\d{1,2})\/)?(\d{1,2}))?/.exec(text(td[i]!))!, place = text(td[i + 2]!), name = text(td[i + 1]!), startDate = ymd(year, m[1]!, m[2]!), endDate = m[4] ? ymd(year, m[3] ?? m[1]!, m[4]) : undefined; if (!isDate(startDate) || !name) return [];
    return [{ source: "中華民國路跑協會", page, name, startDate, endDate, place, city: cityOf(place) ?? cityFromName(place + name), distances: text(td[i + 3]!.split("</td>")[0]!).split(/\s*\/\s*/).filter(Boolean), organizer: "中華民國路跑協會", url: link(/href=["']?([^"' >]+)/i.exec(td[i + 1]!)?.[1], page), sport: "running" as const }];
  });
}
export function parseCtrun(h: string): Raw[] {
  const page = "https://www.ctrun.com.tw/", seen = new Set<string>();
  return h.split(/<div class="col[^"]*" id="eventId_/).slice(1).flatMap((b) => {
    const id = /^\d+/.exec(b)?.[0], m = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/.exec(text(b)); if (!id || !m || seen.has(id)) return []; seen.add(id);
    const name = [...all(b, /<h6[^>]*>([\s\S]*?)<\/h6>/g).slice(0, 1), ...all(b, /<h4[^>]*>([\s\S]*?)<\/h4>/g).slice(0, 1)].map(text).filter(Boolean).join(" "), place = text(/fa-map-marker-alt[\s\S]*?<\/i>([\s\S]*?)<\/li>/.exec(b)?.[1] ?? ""), startDate = ymd(m[1]!, m[2]!, m[3]!);
    if (!isDate(startDate) || !name || /線上|不限地點/.test(place + name)) return [];
    return [{ source: "全統運動報名網", page, name, startDate, place, city: cityOf(place) ?? cityFromName(place), distances: all(b.split("fa-map-marker-alt")[0]!, /badge-danger">([\s\S]*?)</g).map(text).filter((d) => /\d/.test(d)), url: `${page}Activity?EventMain_ID=${id}` }];
  });
}
export function parseJoinnow(h: string): Raw[] {
  const page = "https://www.joinnow.com.tw/", dates = new Map([...h.matchAll(/run-step1\.php\?cnt_id=(\d+)"><h3>[\s\S]*?(\d{4}-\d{2}-\d{2})/g)].map((m) => [m[1]!, m[2]!]));
  return h.split(/<tr data-id="/).slice(1).flatMap((r) => {
    const id = /^\d+/.exec(r)![0], c = r.split(/<td\b[^>]*>/).slice(1), t = c.map(text), m = /(\d{1,2})\/(\d{1,2})/.exec(t[0] ?? ""); if (!m || c.length < 6) return [];
    const y = /20\d\d/.exec(t[3]!)?.[0], startDate = dates.get(id) ?? (y ? ymd(y, m[1]!, m[2]!) : ""); if (!isDate(startDate) || /健行|線上/.test(t[1]! + t[3]!)) return [];
    return [{ source: "Joinnow 一起報名", page, name: t[3]!, startDate, place: t[4]!, city: cityOf(t[2]!), distances: all(c[5]!, /<span>([\s\S]*?)<\/span>/g).map(text), url: `${page}run-step1.php?cnt_id=${id}`, sport: t[1] === "自行車" ? "cycling" as const : undefined }];
  });
}
export function parseCyclist(h: string): Raw[] {
  const page = "https://www.cyclist.org.tw/eventnew.asp", out = new Map<string, Raw>();
  // 標題開頭是日期；列表上的英文日期常是刊登日，不能當活動日期
  for (const m of h.matchAll(/<h\d[^>]*>([\s\S]*?)<\/h\d>[\s\S]*?event_txt\.asp\?pno=(\d+)/g)) {
    const t = text(m[1]!), d = /^(20\d\d)(\d\d)(\d\d)(?:-(\d\d)?(\d\d))?\s*(.+)$/.exec(t), url = `https://www.cyclist.org.tw/event_txt.asp?pno=${m[2]}`, base = { source: "中華民國自行車騎士協會", page, url, distances: [], organizer: "中華民國自行車騎士協會", sport: "cycling" as const };
    if (out.has(url) || /聯賽$|雜誌|講習|研習|入門|沖繩/.test(t)) continue;
    if (!d) { if (/^20\d\d/.test(t)) out.set(url, { ...base, name: t, startDate: "", missing: "日期" }); continue; }
    const startDate = ymd(d[1]!, d[2]!, d[3]!), endDate = d[5] ? ymd(d[1]!, d[4] ?? d[2]!, d[5]) : undefined; if (isDate(startDate)) out.set(url, { ...base, name: `${d[1]} ${d[6]!.trim()}`, startDate, endDate, city: cityFromName(d[6]!) });
  }
  return [...out.values()];
}
export function parseNeverstop(h: string): Raw[] {
  const page = "http://www.neverstop.org.tw/", t = h.replace(/<(?:br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n").split("\n");
  return t.flatMap((l) => { const m = /^(20\d\d)\/(\d\d)\/(\d\d)\([^)]\)\s*(.+)$/.exec(text(l)); if (!m) return []; const name = m[4]!.trim(); return [{ source: "NeverStop／臺北市自由車協會", page, name, startDate: ymd(m[1]!, m[2]!, m[3]!), city: cityFromName(name), distances: [], organizer: "臺北市自由車協會", url: link(/href=["']?([^"' >]+)/i.exec(l)?.[1], page), sport: "cycling" as const }]; });
}
export function parseCtta(h: string): Raw[] {
  const page = "http://www.ctta.org.tw/tw/event/index.aspx"; let name = ""; const out: Raw[] = [];
  for (const m of h.matchAll(/<a[^>]*href="\.\.\/event\/index\.aspx\?kind=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const t = text(m[2]!); if (/^20\d\d/.test(t)) { name = t; continue; } const d = /賽事資訊【\s*(\d{1,2})\/\s*(\d{1,2})/.exec(t); if (!d || !name) continue;
    const startDate = ymd(name.slice(0, 4), d[1]!, d[2]!); if (isDate(startDate) && !out.some((x) => x.name === name)) out.push({ source: "中華民國鐵人三項運動協會", page, name, startDate, city: cityFromName(name), distances: [], organizer: "中華民國鐵人三項運動協會", url: `${page}?kind=${m[1]}`, sport: "triathlon" });
  }
  return out;
}
type Tour = { EventID: string; EventName: string; StartDateTime?: string; EndDateTime?: string; EventStatus?: number; WebsiteURL?: string; PostalAddress?: { City?: string; Town?: string; StreetAddress?: string }; Organizations?: { Name?: string }[] };
export function parseTourism(json: string): Raw[] {
  return ((JSON.parse(json.replace(/^\uFEFF/, "")) as { Events: Tour[] }).Events).flatMap((e) => {
    const name = text(e.EventName), startDate = e.StartDateTime?.slice(0, 10) ?? "", endDate = e.EndDateTime?.slice(0, 10) ?? "";
    if (!/路跑|馬拉松|自行車|單車|鐵人|三鐵|公路賽|Challenge Taiwan/i.test(name) || /攝影|觀鳥|旅遊節|票選|燈會|小旅行|尋寶|體驗|選手之夜|旅宿/.test(name) || !isDate(startDate) || !isDate(endDate)) return [];
    if (Date.parse(endDate) - Date.parse(startDate) > 4 * 86_400_000) return []; // 長期活動不是賽事
    const a = e.PostalAddress ?? {}, city = cityOf(a.City ?? ""), place = text((a.StreetAddress ?? "").slice(0, 60)) || `${a.City ?? ""}${a.Town ?? ""}`;
    return [{ source: "交通部觀光署活動資料", page: "https://data.gov.tw/dataset/7778", name, startDate, endDate: endDate > startDate ? endDate : undefined, place, city, distances: [], organizer: e.Organizations?.[0]?.Name ? text(e.Organizations[0].Name) : undefined, url: link(e.WebsiteURL ?? undefined, "https://data.gov.tw/") }];
  });
}

/** 首頁只有名稱，日期和地點要看各活動的簡章頁 */
export function parseEventpalList(h: string): { name: string; url: string }[] {
  const out = new Map<string, string>(); for (const m of h.matchAll(/ActivityIndex\.action\?showTabContent[^"]*?seqno=([0-9a-f-]{36})"[^>]*?title="([^"]+)"/g)) { const n = text(m[2]!); if (/路跑|馬拉松|自行車|單車|鐵人|三鐵|越野|挑戰賽/.test(n) && !/線上|觀鳥|攝影/.test(n)) out.set(m[1]!, n); }
  return [...out].map(([id, name]) => ({ name, url: `https://www.eventpal.com.tw/FOAS/actions/ActivityIndex.action?showTabContent=&seqno=${id}` }));
}
export function parseEventpal(h: string, name: string, url: string): Raw[] {
  const t = text(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, "")), d = /活動日期\s*[::]?\s*(?:民國)?\s*(20\d\d|1\d\d)\s*[年/.]\s*(\d{1,2})\s*[月/.]\s*(\d{1,2})/.exec(t); if (!d) return [];
  const startDate = ymd(+d[1]! < 1000 ? +d[1]! + 1911 : d[1]!, d[2]!, d[3]!), place = (/(?:活動|集合|起跑)地點\s*:\s*(.{2,80})/.exec(t)?.[1] ?? "").split(/\s*[(（]|\s+[一二三四五六七八九十]+\s*、/)[0]!.trim().slice(0, 40); if (!isDate(startDate)) return [];
  return [{ source: "活動咖 EventPal", page: url, name, startDate, place, city: cityOf(place) ?? cityFromName(name + place), distances: [...new Set([...name.matchAll(/\d+(?:\.\d+)?\s*KM?\b/gi)].map((m) => m[0]))], url }];
}

export const EVENT_SOURCES: Source[] = [
  { id: "taipeimarathon", name: "跑者廣場全國賽會", enabled: true, trust: 1, load: async (f, t) => parseTaipeiMarathon(await f.text("http://www.taipeimarathon.org.tw/contest.aspx"), t) },
  { id: "sportsnet", name: "中華民國路跑協會", enabled: true, trust: 3, load: async (f, t) => { const y = +t.slice(0, 4); return (await Promise.all([y, y + 1].map(async (n) => parseSportsnet(await f.text(`https://www.sportsnet.org.tw/schedule.php?schedule_year=${n}`), n)))).flat(); } },
  { id: "ctrun", name: "全統運動報名網", enabled: true, trust: 2, load: async (f) => parseCtrun(await f.text("https://www.ctrun.com.tw/")) },
  { id: "joinnow", name: "Joinnow 一起報名", enabled: true, trust: 2, load: async (f) => parseJoinnow(await f.text("https://www.joinnow.com.tw/")) },
  { id: "cyclist", name: "中華民國自行車騎士協會", enabled: true, trust: 3, load: async (f) => parseCyclist(await f.text("https://www.cyclist.org.tw/eventnew.asp")) },
  { id: "neverstop", name: "NeverStop／臺北市自由車協會", enabled: true, trust: 3, load: async (f) => parseNeverstop(await f.text("http://www.neverstop.org.tw/")) },
  { id: "ctta", name: "中華民國鐵人三項運動協會", enabled: true, trust: 3, load: async (f) => parseCtta(await f.text("http://www.ctta.org.tw/tw/event/index.aspx?kind=259")) },
  { id: "eventpal", name: "活動咖 EventPal", enabled: true, trust: 2, load: async (f) => (await Promise.all(parseEventpalList(await f.text("https://www.eventpal.com.tw/FOAS/actions/Index.action")).slice(0, 12).map(async (x) => parseEventpal(await f.text(x.url), x.name, x.url)))).flat() },
  { id: "tourism", name: "交通部觀光署活動資料", enabled: true, trust: 2, load: async (f) => parseTourism((await unzip(await f.bytes("https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Event-json.zip"), "EventList.json")).toString("utf8")).filter((e) => e.startDate >= HISTORY_START) },
];
