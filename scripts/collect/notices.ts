// 機關公告列表。水利處、新工處的施工公告會做成草稿；其他只留標題、日期和連結，提醒可能漏掉的封路。
import type { DraftFile } from "../../src/lib/draft.ts";
import { ms } from "../../src/lib/time.ts";
import { text } from "./events.ts";
import { isFast, parseTimes, scrub } from "./pbs.ts";

export type Notice = { title: string; url: string; date: string };
export type NoticeSource = { id: string; name: string; enabled: boolean; url: string; draft: boolean; parse: (h: string, page: string) => Notice[] };
/** 臺北市各機關共用的列表格式 */
export function parseNotices(h: string, page: string): Notice[] {
  return h.split(/<tr\b/).slice(1).flatMap((r) => {
    const a = /<a href="((?:https?:\/\/[^"/]+\/)?News_Content\.aspx[^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(r), d = /(\d{3})-(\d{2})-(\d{2})/.exec(text(r.replace(/<a[\s\S]*?<\/a>/, ""))); if (!a || !d) return [];
    return [{ title: text(a[2]!), url: new URL(a[1]!.replaceAll("&amp;", "&"), page).href, date: `${+d[1]! + 1911}-${d[2]}-${d[3]}` }];
  });
}
/** 新北市各機關共用的列表格式：網址用 16 進位編碼，日期在流水號或文字裡 */
export function parseNtpc(h: string, page: string): Notice[] {
  const plain = h.replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16))).replaceAll("&amp;", "&"), out = new Map<string, Notice>(), parts = plain.split(/(?=<a\b)/i);
  for (const [i, p] of parts.entries()) {
    const a = /^<a\b[^>]*href=["']([^"']*dataserno=[^"']+)["'][^>]*>([\s\S]*?)<\/a>([\s\S]*)/i.exec(p); if (!a) continue;
    const date = /(?:(20\d\d)|(1[12]\d))[-/.](\d{1,2})[-/.](\d{1,2})/, d = date.exec(text(a[2]!)) ?? date.exec(text(a[3]!)) ?? date.exec(text((parts[i - 1] ?? "").slice(-300))), title = text(a[2]!).replace(date, "").replace(/\s*新北市政府\S{2,6}局\s*$/, "").trim(), url = new URL(a[1]!, page).href;
    if (d && title.length > 5 && !out.has(url)) out.set(url, { title, url, date: `${d[1] ?? +d[2]! + 1911}-${d[3]!.padStart(2, "0")}-${d[4]!.padStart(2, "0")}` });
  }
  return [...out.values()];
}
const tp = (id: string, name: string, url: string, draft: boolean): NoticeSource => ({ id, name, enabled: true, url, draft, parse: parseNotices }), nt = (id: string, name: string, url: string): NoticeSource => ({ id, name, enabled: true, url, draft: false, parse: parseNtpc });
export const NOTICE_SOURCES: NoticeSource[] = [
  tp("heo", "臺北市水利處", "https://heo.gov.taipei/News.aspx?n=1FE45A3FEA3D194E&sms=72544237BBE4C5F6", true),
  tp("nco", "臺北市新工處", "https://nco.gov.taipei/News.aspx?n=BB8CF6F431E10630&sms=72544237BBE4C5F6", true),
  tp("dot", "臺北市交通局", "https://dot.gov.taipei/News.aspx?n=C41A7FC0570A20B3&sms=72544237BBE4C5F6", false),
  tp("td", "臺北市交通警察大隊", "https://td.police.gov.taipei/News.aspx?n=B19CFD7B4346611D&sms=72544237BBE4C5F6", false),
  nt("ntpw", "新北市工務局", "https://www.publicwork.ntpc.gov.tw/home.jsp?id=d127e0ce0f4f407b"),
  nt("nttraffic", "新北市交通局", "https://www.traffic.ntpc.gov.tw/home.jsp?id=54fa46e9e522dde4"),
];
/** 疏散門陸續開啟是解除，不是封閉 */
export const isReopen = (n: Notice) => /開啟|恢復通行|開放通行/.test(n.title) && !/封閉|關閉|封路/.test(n.title.replace(/維持封閉/, ""));
const HIT = /管制|改道|封閉|封路|銑鋪|禁止通行|升旗|路跑|馬拉松|繞圈/, NOT = /完工|完成|金質獎|採訪通知|動土|說明會|招標|澄清|查獲|停車格|解除/;
export const isLead = (n: Notice) => HIT.test(n.title) && !NOT.test(n.title);

/** 內文放在網頁給搜尋引擎看的結構化欄位裡 */
export function articleBody(h: string): string { const m = /"articleBody"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(h); try { return m ? text(JSON.parse(m[1]!) as string) : ""; } catch { return ""; } }
/** 新北的網頁沒有結構化欄位，內文夾在「內 容」和「聯絡人」或「瀏覽人次」之間 */
export function ntpcBody(h: string): string {
  const t = text(h.replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16))).replace(/<(script|style)[\s\S]*?<\/\1>/g, ""));
  return (/內\s*容\s*:\s*([\s\S]*?)(?:主辦單位聯絡人|新聞聯絡人|聯絡人|瀏覽人次|回上頁|$)/.exec(t)?.[1] ?? "").trim();
}
/** 只留說明時間、地點和管制方式的句子 */
export function gist(title: string, body: string): string {
  const clean = body.replace(/^\s*發稿單位[\s\S]*?新聞聯絡人[\s\S]*?電話:?\s*[\d()#\-\s轉、]+/, "").replace(title, "").trim();
  // 日期和「封閉」常分在兩句寫，兩種都要留
  const s = clean.split(/(?<=[。;；])/).filter((x) => (/封閉|管制|改道|改行|禁止/.test(x) && /\d/.test(x)) || /全線封閉|全面封閉/.test(x) || (/\d+\s*[月/]\s*\d+/.test(x) && /\d+\s*[時:]/.test(x))); let out = title;
  for (const x of s) { if (out.length + x.length > 450) break; out += "\n" + x.trim(); } return scrub(out);
}
export function noticeDraft(n: Notice, body: string, s: NoticeSource, today: string, fetchedAt: string): DraftFile | { skip: string } {
  const excerpt = gist(n.title, body), all = excerpt.normalize("NFKC"); if (!/封閉|封路|管制|禁止通行/.test(all)) return { skip: "沒有封閉或管制" }; if (isFast(n.title)) return { skip: "汽車專用道路" };
  const inTitle = parseTimes(n.title, n.date), time = "windows" in inTitle ? inTitle : parseTimes(excerpt.split("\n")[1] ?? "", n.date), windows = "windows" in time ? time.windows : [];
  const until = windows.at(-1)?.end ?? lastDate(n.title, n.date); if (until && ms(until.length === 10 ? `${until}T23:59:59+08:00` : until) <= ms(`${today}T00:00:00+08:00`)) return { skip: "已結束" };
  const name = ((/只出不進/.test(n.title) ? undefined : /「([^」]{3,60})」/.exec(n.title)?.[1]) ?? n.title.replace(/[,，。].*$/, "")).slice(0, 60), key = (/[?&](?:s|dataserno)=([0-9A-F]+)/i.exec(n.url)?.[1] ?? "").toLowerCase(), gate = /疏散門|越堤/.test(n.title) && /只出不進|關閉/.test(n.title) || /只出不進/.test(n.title), river = !gate && /河濱|自行車道|堤外|水防道路|疏散門/.test(n.title), event = /馬拉松|路跑|RUN|市集|晚會|典禮|週年慶|活動/.test(n.title); if (!key) return { skip: "沒有編號" };
  return { excerpt, issues: ["windows" in time ? "時間是程式從文字讀出，請對照片段" : `${time.reason}，請看片段填寫`, "請對照原公告的起訖點畫線"], closure: {
    id: `${n.date}-${s.id}-${key}`, title: name, category: gate ? "floodgate" : river ? "riverside" : event ? "event" : "roadwork", status: "confirmed", basis: "government", severity: /全線封閉|全面封閉/.test(all) ? "full" : /車道封閉|部分車道|分段|單側|半側/.test(all) ? "partial" : "unknown", bicycleAccess: "unknown", windows,
    segments: [{ name, geometry: null, problem: "請依公告的起訖點畫線", extent: "approximate", level: river ? "riverside" : "ground", direction: "unknown" }], city: [/^nt/.test(s.id) ? "new_taipei" : "taipei"], sources: [{ name: s.name, url: n.url, publishedAt: n.date, fetchedAt, readFrom: ["text"] }],
  } };
}
/** 標題裡最後一個日期，用來判斷是不是已經結束 */
function lastDate(title: string, base: string): string | undefined {
  const t = title.normalize("NFKC"), all = [...t.matchAll(/(?:(1\d\d)[年/])?(\d{1,2})[月/](\d{1,2})(?:\s*[-~至]\s*(\d{1,2})(?![\d/月:時]))?/g)].map((m) => { const y = m[1] ? +m[1] + 1911 : +base.slice(0, 4) + (+m[2]! < +base.slice(5, 7) - 6 ? 1 : 0); return `${y}-${m[2]!.padStart(2, "0")}-${(m[4] ?? m[3]!).padStart(2, "0")}`; });
  return all.sort().at(-1);
}
