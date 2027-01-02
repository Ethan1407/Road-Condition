// 機關公告列表。水利處、新工處的施工公告會做成草稿；其他只留標題、日期和連結，提醒可能漏掉的封路。
import type { DraftFile } from "../../src/lib/draft.ts";
import type { CountyCode } from "../../src/lib/counties.ts";
import { ms } from "../../src/lib/time.ts";
import { text } from "./events.ts";
import { isFast, parseTimes, scrub } from "./pbs.ts";

export type Notice = { title: string; url: string; date: string };
export type NoticeSource = { id: string; name: string; enabled: boolean; url: string; draft: boolean; city: CountyCode; /** 只談公車改道的來源不產生更新草稿 */ bus?: boolean; /** 從 GitHub 連不上，只在使用者的電腦抓 */ local?: boolean; /** 網站明白拒絕讀取：等於停用，不再發請求，電腦也不代抓 */ refuses?: boolean; parse: (h: string, page: string) => Notice[] };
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
/** 桃園市交通局：表格第一欄是日期 */
export function parseTyTraffic(h: string, page: string): Notice[] {
  const out = new Map<string, Notice>();
  for (const r of h.split(/<tr\b/).slice(1)) { const a = /<a\b[^>]*href="(upt\.aspx\?p0=\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(r), d = /(1\d\d)\/(\d{2})\/(\d{2})/.exec(text(r)); if (a && d) { const url = new URL(a[1]!, page).href; out.set(url, { title: text(a[2]!), url, date: `${+d[1]! + 1911}-${d[2]}-${d[3]}` }); } }
  return [...out.values()];
}
/** 桃園市警分局：完整標題在 title 屬性。摘要常有嫌犯資料，不讀 */
export function parseTyPolice(h: string, page: string): Notice[] {
  return [...h.matchAll(/<a\b[^>]*href="([^"]*action=view[^"]*|index-\d+-0-\d+)"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].flatMap((m) => { const d = /更新日期[:：]\s*(\d{3,4})(-\d{2}-\d{2})/.exec(text(m[3]!)); return d ? [{ title: text(m[2]!), url: new URL(m[1]!.replaceAll("&amp;", "&"), page).href, date: `${+d[1]! < 1911 ? +d[1]! + 1911 : d[1]!}${d[2]!}` }] : []; });
}
/** 各縣市網站通用的列表：一個連結配一個日期。日期只從同一列找，免得拿到隔壁那則的；標題裡的日期可能是活動日，最後才用 */
export function parseList(h: string, page: string): Notice[] {
  const plain = h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16))).replaceAll("&amp;", "&").replace(/<\/?(?:tr|li)\b[^>]*>|<div\b[^>]*(?:role="row"|css_tr)[^>]*>/gi, "⏎"), parts = plain.split(/(?=<a\b)/i), out = new Map<string, Notice>();
  const date = /(?<!\d)(20\d\d|1[12]\d)\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)/, two = (x: string) => x.padStart(2, "0");
  for (const [i, p] of parts.entries()) {
    const a = /^<a\b([^>]*?)href=["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a>([\s\S]*)/i.exec(p); if (!a || /^(?:javascript|mailto|tel):/i.test(a[2]!)) continue;
    const label = text(a[4]!), prev = text(parts[i - 1]?.replace(/^<a\b[\s\S]*?<\/a>/i, "") ?? ""), d = date.exec(prev.split("⏎").at(-1)!.slice(-40)) ?? date.exec(text(a[5]!).split("⏎")[0]!.slice(0, 80)) ?? date.exec(label); if (!d) continue;
    // 連結文字常常連日期、單位、編號一起包進去，只留標題
    const title = label.replace(/^\s*(?:New\s+|\d{1,3}\s+)/, "").replace(/^(?:\S{2,12}\s+){0,3}(?:20\d\d|1[12]\d)-\d{2}-\d{2}\s+(?:交通資訊\s+)?/, "").replace(/\s(?:20\d\d|1[12]\d)-\d{2}-\d{2}$/, "").trim(), url = new URL(a[2]!, page).href;
    if (title.length > 5 && !out.has(url)) out.set(url, { title: title.slice(0, 200), url, date: `${+d[1]! < 1911 ? +d[1]! + 1911 : d[1]!}-${two(d[2]!)}-${two(d[3]!)}` });
  }
  return [...out.values()];
}
const tp = (id: string, name: string, url: string, draft: boolean): NoticeSource => ({ id, name, enabled: true, url, draft, city: "taipei", parse: parseNotices }), ty = (id: string, name: string, url: string): NoticeSource => ({ ...tp(id, name, url, true), city: "taoyuan" }), nt = (id: string, name: string, url: string): NoticeSource => ({ id, name, enabled: true, url, draft: false, city: "new_taipei", parse: parseNtpc }), at = (city: CountyCode, id: string, name: string, url: string): NoticeSource => ({ id, name, enabled: true, url, draft: false, city, parse: parseList });
export const NOTICE_SOURCES: NoticeSource[] = [
  tp("heo", "臺北市水利處", "https://heo.gov.taipei/News.aspx?n=1FE45A3FEA3D194E&sms=72544237BBE4C5F6", true),
  tp("nco", "臺北市新工處", "https://nco.gov.taipei/News.aspx?n=BB8CF6F431E10630&sms=72544237BBE4C5F6", true),
  { ...tp("dot", "臺北市交通局", "https://dot.gov.taipei/News.aspx?n=C41A7FC0570A20B3&sms=72544237BBE4C5F6", false), bus: true },
  tp("td", "臺北市交通警察大隊", "https://td.police.gov.taipei/News.aspx?n=B19CFD7B4346611D&sms=72544237BBE4C5F6", false),
  nt("ntpw", "新北市工務局", "https://www.publicwork.ntpc.gov.tw/home.jsp?id=d127e0ce0f4f407b"),
  nt("nttraffic", "新北市交通局", "https://www.traffic.ntpc.gov.tw/home.jsp?id=54fa46e9e522dde4"),
  ty("tyopc", "桃園市新工處", "https://opc.tycg.gov.tw/News.aspx?n=9330&sms=13483"),
  ty("tyoram", "桃園市養工處", "https://oram.tycg.gov.tw/News.aspx?n=9204&sms=13433"),
  { ...ty("tytraffic", "桃園市交通局", "https://traffic.tycg.gov.tw/businessD/post/list.aspx"), draft: false, local: true, parse: parseTyTraffic },
  // 各分局的「交通」分類和交警大隊。蘆竹分局的分類停在 2023 年，不收
  ...([["tydaxi", "大溪警分局", "daxi", 384], ["tytaoyuan", "桃園警分局", "taoyuan", 360], ["tyzhongli", "中壢警分局", "zhongli", 348], ["typingzhen", "平鎮警分局", "pingzhen", 396], ["tybade", "八德警分局", "bade", 408], ["tyyangmei", "楊梅警分局", "yangmei", 333], ["tyguishan", "龜山警分局", "guishan", 420], ["tydayuan", "大園警分局", "dayuan", 372], ["tylongtan", "龍潭警分局", "longtan", 444]] as const).map(([id, name, dir, cat]) => ({ ...ty(id, `桃園市${name}`, `https://www.typd.gov.tw/${dir}/index.php?catid=${cat}&cid=5`), draft: false, parse: parseTyPolice })),
  { ...ty("tytpd", "桃園市交警大隊（最新消息）", "https://traffic2.tyhp.gov.tw/index-15"), draft: false, local: true, refuses: true, parse: parseTyPolice }, // robots.txt 禁止全部讀取，2027-01-02 起停用
  { ...ty("tytpdinfo", "桃園市交警大隊（交通訊息）", "https://traffic2.tyhp.gov.tw/index-55"), draft: false, local: true, refuses: true, parse: parseTyPolice },
  // 其他縣市：只取符合交管關鍵字的標題當線索，對到活動時才讀內文。查證結果在 docs/sources.md
  at("taichung", "tccon", "臺中市建設局", "https://www.construction.taichung.gov.tw/27778/Lpsimplelist"),
  at("taichung", "tctraffic", "臺中市交通局", "https://www.traffic.taichung.gov.tw/news/index.asp?Parser=9,4,617"),
  at("taichung", "tcpolice", "臺中市交通警察大隊", "https://www.police.taichung.gov.tw/traffic/home.jsp?id=10&parentpath=0,1"),
  at("yilan", "yilan", "宜蘭縣政府", "https://www.e-land.gov.tw/News.aspx?n=2720&sms=12290&page=1&PageSize=60"),
  at("nantou", "sunmoon", "日月潭國家風景區管理處", "https://www.sunmoonlake.gov.tw/News/Articles?a=13"),
  at("hualien", "hlpolice", "花蓮縣警察局", "https://www.hlpb.gov.tw/subsystems/1/contents?node=16"),
  { ...at("tainan", "tntraffic", "臺南市交通局", "https://traffic.tainan.gov.tw/Announcement/trafficcontrol"), draft: true }, // 每則都寫明時段和路段，直接做成草稿
  at("kaohsiung", "khtraffic", "高雄市交通局", "https://www.tbkc.gov.tw/Message/Bulletin/News"),
  at("taitung", "taitung", "臺東縣政府", "https://www.taitung.gov.tw/News.aspx?n=13370&sms=12652&page=1&PageSize=60"),
  { ...at("hsinchu_city", "hctraffic", "新竹市交通處", "https://dep-traffic.hccg.gov.tw/ch/home.jsp?id=19&parentpath=0,3"), refuses: true }, // 一直回 403，停用
  at("hsinchu", "hsinchu", "新竹縣政府", "https://www.hsinchu.gov.tw/News.aspx?n=153&sms=8603&page=1&PageSize=60"),
  at("pingtung", "pingtung", "屏東縣政府", "https://www.pthg.gov.tw/News.aspx?n=EC690F93E81FF22D&sms=90586F8A7E5F4397&page=1&PageSize=60"),
  at("miaoli", "miaoli", "苗栗縣交通安全網", "https://traffic.miaoli.gov.tw/News.aspx?n=2398&sms=10274&page=1&PageSize=60"),
  at("changhua", "chpolice", "彰化縣警察局", "https://www.chpb.gov.tw/Announcement/C002100"),
  at("penghu", "phpolice", "澎湖縣警察局", "https://www.phpb.gov.tw/home.jsp?id=331"),
  at("kinmen", "kinmen", "金門縣政府", "https://www.kinmen.gov.tw/News.aspx?n=1BC6B0D9638A6EE2&sms=A2C62D68901B977C&page=1&PageSize=60"),
];
/** 疏散門陸續開啟是解除，不是封閉 */
export const isReopen = (n: Notice) => /開啟|恢復通行|開放通行/.test(n.title) && !/封閉|關閉|封路/.test(n.title.replace(/維持封閉/, ""));
const HIT = /管制|封橋|刨鋪|夜間.{0,4}施工|陽明山花季|天燈節|交管|交通疏導|交通資訊|交通措施|改道|封閉|封路|銑鋪|禁止通行|升旗|路跑|馬拉松|繞圈/, NOT = /完工(?!倒數)|完成|金質獎|採訪通知|動土|說明會|招標|澄清|查獲|停車格|解除|無人機|碰撞/;
export const isLead = (n: Notice) => HIT.test(n.title) && !NOT.test(n.title);

/** 內文放在網頁給搜尋引擎看的結構化欄位裡 */
export function articleBody(h: string): string { const m = /"articleBody"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(h); try { return m ? text(JSON.parse(m[1]!) as string) : ""; } catch { return ""; } }
/** 新北的網頁沒有結構化欄位，內文夾在「內 容」和「聯絡人」或「瀏覽人次」之間 */
export function ntpcBody(h: string): string {
  const t = text(h.replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16))).replace(/<(script|style)[\s\S]*?<\/\1>/g, ""));
  return (/內\s*容\s*:\s*([\s\S]*?)(?:主辦單位聯絡人|新聞聯絡人|聯絡人|瀏覽人次|回上頁|$)/.exec(t)?.[1] ?? "").trim();
}
/** 各機關的內文放在不同位置，依序試 */
export function bodyOf(h: string, title = ""): string {
  const a = articleBody(h); if (a) return a; const t = text(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ""));
  return (/發布單位:\S+\s+([\s\S]*?)(?:相關圖片|相關檔案|上版日期)/.exec(t)?.[1] ?? /推薦此新聞\s*([\s\S]*?)(?:\|?\s*相關檔案|最後修改日期)/.exec(t)?.[1] ?? /更新日期:\s*\d{4}-\d{2}-\d{2}\s+([\s\S]*?)回上頁/.exec(t)?.[1] ?? "").replaceAll("&rarr;", "→").trim() || ntpcBody(h) || afterTitle(h, title);
}
/** 其他縣市的網頁沒有共同格式：從標題最後一次出現的地方讀到頁尾的附件、瀏覽人次為止 */
function afterTitle(h: string, title: string): string {
  const squash = (s: string) => text(s.replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16)))), t = squash(h.replace(/<(script|style|nav|footer)[\s\S]*?<\/\1>/gi, "")), i = title.length > 5 ? t.lastIndexOf(squash(title).slice(0, 40)) : -1;
  return i < 0 ? "" : t.slice(i + squash(title).length).split(/相關檔案|相關附件|附件下載|檔案下載|瀏覽人次|點閱數|最後更新|更新日期|回上一?頁|回列表|上一[則篇]/)[0]!.replace(/(?:承辦人員?|聯\s*絡\s*人|撰稿人)\s*[::]\s*(?:\S{2,8}\s+)?\S{2,4}/g, "").trim().slice(0, 6000);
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
  const name = ((/只出不進/.test(n.title) ? undefined : /「([^」]{3,60})」/.exec(n.title)?.[1]) ?? n.title.replace(/[,，。].*$/, "")).slice(0, 60), key = (/[?&](?:s|dataserno|p0)=([0-9A-F]+)/i.exec(n.url)?.[1] ?? /[?&]id=(\d+|[0-9a-f]{8})(?:-[0-9a-f-]{27})?(?:&|$)/.exec(n.url)?.[1] ?? /\/(\d{3,})(?:\/post)?(?:[?#]|$)/.exec(n.url)?.[1] ?? "").toLowerCase(), gate = /疏散門|越堤/.test(n.title) && /只出不進|關閉/.test(n.title) || /只出不進/.test(n.title), river = !gate && /河濱|自行車道|堤外|水防道路|疏散門/.test(n.title), event = /馬拉松|路跑|RUN|市集|晚會|典禮|週年慶|活動/.test(n.title); if (!key) return { skip: "沒有編號" };
  return { excerpt, issues: ["windows" in time ? "時間是程式從文字讀出，請對照片段" : `${time.reason}，請看片段填寫`, "請對照原公告的起訖點畫線"], closure: {
    id: `${n.date}-${s.id}-${key}`, title: name, category: gate ? "floodgate" : river ? "riverside" : event ? "event" : "roadwork", status: "confirmed", basis: "government", severity: /全線封閉|全面封閉/.test(all) ? "full" : /車道封閉|部分車道|分段|單側|半側/.test(all) ? "partial" : "unknown", bicycleAccess: "unknown", windows,
    segments: [{ name, geometry: null, problem: "請依公告的起訖點畫線", extent: "approximate", level: river ? "riverside" : "ground", direction: "unknown" }], city: [s.city], sources: [{ name: s.name, url: n.url, publishedAt: n.date, fetchedAt, readFrom: ["text"] }],
  } };
}
/** 標題裡最後一個日期，用來判斷是不是已經結束。「12 月 23 日起」沒寫結束日，不能判斷 */
export function lastDate(title: string, base: string): string | undefined {
  const t = title.normalize("NFKC").replace(/(\d{1,2}月)(\d{1,2}(?:[-~至]\d{1,2})?日)([及、])(?=\d{1,2}(?:[-~至]\d{1,2})?日)/g, "$1$2$3$1"); if (/\d\s*日?\s*(?:\([^)]*\))?\s*(?:上午|下午|晚間|夜間|晚上|\d{1,2}[時:]\d{0,2})*起/.test(t)) return undefined; const all = [...t.matchAll(/(?:(1\d\d)[年/])?(\d{1,2})[月/](\d{1,2})(?:\s*日?\s*[-~至]\s*(\d{1,2})(?![\d/月:時]))?/g)].map((m) => { const y = m[1] ? +m[1] + 1911 : +base.slice(0, 4) + (+m[2]! < +base.slice(5, 7) - 6 ? 1 : 0); return `${y}-${m[2]!.padStart(2, "0")}-${(m[4] ?? m[3]!).padStart(2, "0")}`; });
  return all.sort().at(-1);
}
