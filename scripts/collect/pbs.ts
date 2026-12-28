// 警廣即時路況 → 雙北桃園的施工與管制草稿。路線一律由人確認，這裡只提供候選。
import inside from "@turf/boolean-point-in-polygon";
import type { MultiPolygon } from "geojson";
import { CITY_NAMES, COVERED_CITY_NAMES } from "../../src/lib/config.ts";
import coverage from "../../src/lib/coverage.json" with { type: "json" };
import type { DraftFile } from "../../src/lib/draft.ts";
import { addDays, isDate, ms } from "../../src/lib/time.ts";

export type PbsRow = { UID: string; srcdetail: string; roadtype: string; areaNm: string; road: string; comment: string; happendate: string; happentime: string; modDttm: string; x1: string; y1: string; direction: string };
export type Win = { start: string; end: string };
export const FAST = /國道|高速公路|快速|台\s*(61|62|64|65|66|68)\s*(甲|乙)?\s*線|市民高架|水快|水源快速|洲美快|洲美高架|環快|建國高架|新生高架/;
const NOISE = /儀控|停車場|高乘載|事故|壅塞|回堵|解除|結束管制|排除|車多|下雪|降雪|號誌故障/;
const CLOSED = /封閉|管制|禁止|改道|改行|封路|不得通行|禁行/;
/** 座標有時會填錯，文字提到其他縣市就不收 */
const ELSEWHERE = new RegExp([...CITY_NAMES.filter((c) => !COVERED_CITY_NAMES.includes(c)), "高楠公路", "南區養護", "中區養護", "東區養護"].join("|"));
const pad = (n: number | string) => String(n).padStart(2, "0");

/** 標題講的是不是汽車專用道路。河濱自行車道只是拿高架橋當地標；同時提到一般道路的也要收 */
export function isFast(title: string): boolean {
  const t = title.normalize("NFKC"); if (!FAST.test(t) || /自行車道|河濱|水防道路|堤外/.test(t)) return false;
  return !t.split(/[、,及與]/).some((p) => !FAST.test(p) && /(區|鄉|鎮)?[\p{Script=Han}]{1,4}(路|街)(?!面|線|段)/u.test(p) && !/匝道/.test(p));
}
/** 只在文字裡剛好有一組日期和一組時間時才填；有好幾段就留白讓人看，不猜 */
export function parseTimes(raw: string, base: string): { windows: Win[] } | { reason: string } {
  const s = raw.normalize("NFKC").replace(/台?\d*線?\d+K\+?\d*/gi, " ").replace(/\([一二三四五六日]\)/g, "").replace(/\s+/g, "").replace(/至至/g, "至");
  const D = "(?:(\\d{2,3})[年/.])?(\\d{1,2})[月/](\\d{1,2})日?", TO = "(?:起)?(?:~|至|到|-|–)";
  const date = (y: string | undefined, m: string, d: string, near: string) => {
    if (y) return `${+y + 1911}-${pad(m)}-${pad(d)}`;
    const c = [-1, 0, 1].map((k) => `${+near.slice(0, 4) + k}-${pad(m)}-${pad(d)}`).filter(isDate); return c.sort((a, b) => Math.abs(ms(a) - ms(near)) - Math.abs(ms(b) - ms(near)))[0] ?? "";
  };
  // 「12/26.9時~12/31.21時」是連續管制，不是每天固定時段
  const H = "[.,，]?(?:上午|早上|中午|下午|傍晚|晚上|晚間|夜間|凌晨)?(\\d{1,2})(?::(\\d{2}))?[時點]?", long = [...s.matchAll(new RegExp(`${D}${H}${TO}${D}${H.slice(0, -1)}`, "g"))];
  if (long.length === 1) {
    const m = long[0]!, a = date(m[1], m[2]!, m[3]!, base), b = date(m[6], m[7]!, m[8]!, a || base);
    if (new RegExp(D).test(s.replace(m[0], "，"))) return { reason: "公告有好幾段日期" };
    if (isDate(a) && isDate(b) && +m[4]! < 24 && +m[9]! < 24) { const at = m[0].search(/起?(?:~|至|到|-|–)(?=(?:\d{2,3}[年/.])?\d{1,2}[月/])/), h = (n: string, s: string) => pad(+n + (+n < 12 && /下午|傍晚|晚|夜/.test(s) ? 12 : 0)), w = { start: `${a}T${h(m[4]!, m[0].slice(0, at))}:${m[5] ?? "00"}:00+08:00`, end: `${b}T${h(m[9]!, m[0].slice(at))}:${m[10] ?? "00"}:00+08:00` }; if (ms(w.end) > ms(w.start)) return { windows: [w] }; }
    return { reason: "日期看不懂" };
  }
  const range = new RegExp(`${D}${TO}(?:(?:(\\d{2,3})[年/.])?(\\d{1,2})[月/])?(\\d{1,2})日?(?![\\d:時點])`, "g"), ranges = [...s.matchAll(range)].map((m) => { const a = date(m[1], m[2]!, m[3]!, base); return { a, b: date(m[4], m[5] ?? m[2]!, m[6]!, a || base), at: m.index, len: m[0].length }; });
  let rest = s; for (const r of ranges) rest = rest.replace(s.slice(r.at, r.at + r.len), "□");
  const singles = [...rest.matchAll(new RegExp(D, "g"))].map((m) => date(m[1], m[2]!, m[3]!, base));
  if (ranges.length > 1 || (ranges.length && singles.length) || new Set(singles).size > 1) return { reason: "公告有好幾段日期" };
  const from = ranges[0]?.a ?? singles[0] ?? base, to = ranges[0]?.b ?? from; if (!isDate(from) || !isDate(to) || to < from) return { reason: "日期看不懂" };
  const P = "(上午|早上|中午|下午|傍晚|晚上|晚間|夜間|晚|凌晨)?", T = "(\\d{1,2})(?:[:時點](\\d{2})?分?|(\\d{2})(?=~|至|到|隔|翌|$|[^\\d]))?整?時?", hours = [...rest.replace(/□/g, "，").matchAll(new RegExp(`${P}${T}(?:(?:起)?(?:~|至|到|-)(隔日|翌日|次日|隔天)?|(隔日|翌日|次日|隔天))${P}${T}(?=時|止|$|[^\\d/月])`, "g"))]
    .map((m) => { const h = (p: string | undefined, a: string, b?: string, c?: string) => { let n = +a; if (p && /下午|傍晚|晚|夜/.test(p) && n < 12) n += 12; if (p === "凌晨" && n === 12) n = 0; return n * 60 + +(b ?? c ?? 0); }; return { a: h(m[1], m[2]!, m[3], m[4]), b: h(m[7], m[8]!, m[9], m[10]), next: !!(m[5] ?? m[6]), clear: !!(m[3] ?? m[4] ?? m[9] ?? m[10] ?? m[1] ?? m[5] ?? m[6]) || /時/.test(m[0]) || /^時|^止/.test(rest.slice(m.index + m[0].length)) }; })
    .filter((h) => h.clear && h.a <= 1440 && h.b <= 1440);
  const uniq = [...new Map(hours.map((h) => [`${h.a}-${h.b}`, h])).values()];
  if (uniq.length !== 1) return { reason: uniq.length ? "公告有好幾段時間" : "公告沒有寫明時間" };
  const { a, b } = uniq[0]!, cross = uniq[0]!.next || b <= a, days = Math.round((ms(to) - ms(from)) / 86_400_000) + 1; if (days > 60) return { reason: "期間很長，請用每天固定時段填寫" };
  const iso = (d: string, m: number) => (m === 1440 ? `${addDays(d, 1)}T00:00:00+08:00` : `${d}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00+08:00`);
  // 「3 日至 4 日夜間 22 時起至隔日下午 18 時止」指的是 4 日 18 時結束，最後一天不會再多一晚
  const nights = cross && b >= 720 && days > 1 ? days - 1 : days;
  // 跨午夜的「12/28 至 12/31 每日 22 時至翌日 6 時」：31 日晚上那段也算
  return { windows: Array.from({ length: nights }, (_, i) => addDays(from, i)).map((d) => ({ start: iso(d, a), end: iso(cross ? addDays(d, 1) : d, b) })) };
}

/** 「主任王小明說明」這種寫法，只留職稱 */
export const NAMED = /(主任|處長|科長|局長|所長|隊長|股長|組長|司長|工程司|發言人)(?!說明|表示|指出|強調|提醒|呼籲|補充)[\p{Script=Han}○]{2,3}?(說明|表示|指出|強調|提醒|呼籲|補充|說(?=[,，:：])|(?=[\s,，、(（]|$))/gu;
/** 「王小明主任」：姓名在職稱前面，前面是單位名（處、局、所…）的不算 */
export const NAME_FIRST = /(^|[\s,，。;；、:：(（])[\p{Script=Han}○]{1,2}(?![處局所科隊課室部會組段])[\p{Script=Han}○](主任|處長|科長|局長|所長|隊長|股長|組長|司長|工程司|發言人)(?=[\s,，、:：說表指強提呼補])/gu;
/** 去掉電話、信箱和聯絡人姓名 */
export const scrub = (s: string) => s.replace(/\r/g, "").replace(/(?:\+?886[-\s]?|0)\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?:#\d+)?/g, "（電話省略）").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "（信箱省略）").replace(/(記者|聯絡人|承辦人|負責人)[:：]?\s*[\p{Script=Han}○]{2,14}/gu, "$1（姓名省略）").replace(NAMED, "$1$2").replace(NAME_FIRST, "$1$2").trim();
const agency = (s: string) => s.replace(/[-+].*$/, "").replace(/(FAX|記者.*|臺北臺|臺北分臺)$/g, "").trim();
const roadName = (r: PbsRow) => /台\s*\d+\s*[甲乙丙丁]?\s*線/.exec(`${r.areaNm} ${r.comment}`.normalize("NFKC"))?.[0].replace(/\s/g, "") ?? /([\p{Script=Han}]{2,8}(?:路|街|大道|橋)(?:[一二三四五六七八九十\d]+段)?)/u.exec(r.comment.normalize("NFKC").replace(/【[^】]*】|封閉|施工時間|管制路段|管制範圍|管制地點/g, " "))?.[1] ?? "";
export type PbsResult = { drafts: DraftFile[]; skipped: Record<string, number> };
export function pbsDrafts(rows: PbsRow[], today: string, fetchedAt: string, near?: (p: [number, number], name: string) => DraftFile["closure"]["segments"][number]["candidates"]): PbsResult {
  const skipped: Record<string, number> = {}, skip = (why: string) => { skipped[why] = (skipped[why] ?? 0) + 1; return []; }, seen = new Set<string>();
  const drafts = [...rows].sort((a, b) => b.UID.localeCompare(a.UID, "en", { numeric: true })).flatMap((r): DraftFile[] => {
    const p: [number, number] = [+r.x1, +r.y1], body = scrub(r.comment), t = `${r.areaNm} ${r.road} ${body}`.normalize("NFKC");
    if (!/施工|管制/.test(r.roadtype) || !p.every(Number.isFinite) || !inside(p, coverage as MultiPolygon)) return [];
    if (ELSEWHERE.test(t.replaceAll("台", "臺"))) return skip("文字提到其他縣市，座標可能有誤"); if (/聽眾/.test(r.srcdetail)) return skip("民眾回報"); if (FAST.test(r.areaNm.normalize("NFKC")) || FAST.test(t.slice(0, 40))) return skip("汽車專用道路"); if (NOISE.test(body) && !/封閉/.test(body)) return skip("即時路況，不是預告"); if (!CLOSED.test(body)) return skip("沒有封閉或管制");
    const uid = r.UID.replace(/-\d+$/, ""); if (seen.has(uid)) return []; seen.add(uid); // 同一件事的舊版本
    const time = parseTimes(body, r.happendate), windows = "windows" in time ? time.windows : [], end = windows.at(-1)?.end;
    if (end && ms(end) <= ms(`${today}T00:00:00+08:00`)) return skip("已結束");
    if (!end && ms(r.modDttm.slice(0, 10)) < ms(addDays(today, -120))) return skip("太久沒更新");
    const name = roadName(r), candidates = near?.(p, name), event = r.roadtype === "交通管制", title = (/【([^】]{2,40})】/.exec(body)?.[1] ?? `${name || r.areaNm || "道路"}${event ? "管制" : "施工"}`).slice(0, 60);
    if (!windows.length) { const k = title + name; if (seen.has(k)) return skip("同一件事重複通報"); seen.add(k); }
    const issues = [...("reason" in time ? [`${time.reason}，請看片段填寫`] : ["時間是程式從文字讀出，請對照片段"]), "來源是警廣轉報，建議再查主管機關公告"];
    return [{ excerpt: body.slice(0, 900), issues, closure: {
      id: `${windows[0]?.start.slice(0, 10) ?? r.happendate}-pbs-${uid.toLowerCase()}`, title, category: event ? "event" : /台7|北橫|台9甲|陽金|山/.test(name + r.areaNm) ? "mountain" : "roadwork", status: "confirmed", basis: "government",
      severity: /全線封閉|全線管制|雙向封閉/.test(body) ? "full" : /車道|\d線/.test(body) ? "partial" : /封閉施工/.test(body) ? "full" : "unknown", bicycleAccess: "unknown", windows,
      segments: [{ name: name || r.areaNm || "請填路段", geometry: null, ...(candidates?.length ? { candidates } : {}), problem: "請依片段的起訖點畫線", extent: "approximate", level: "ground", direction: "unknown" }],
      city: cityOf(p), sources: [{ name: `警廣即時路況${agency(r.srcdetail) ? `（${agency(r.srcdetail)}）` : ""}`, url: "https://data.gov.tw/dataset/15221", publishedAt: r.modDttm.slice(0, 10), fetchedAt, readFrom: ["text"] }],
    } }];
  });
  return { drafts, skipped };
}
/** 界線檔依臺北、新北、桃園的順序存；同一市可能有好幾塊，所以用已知的點判斷 */
const KNOWN = { taipei: [121.5654, 25.033], new_taipei: [121.4657, 25.0119], taoyuan: [121.301, 24.9937] } as const;
const polys = (coverage as MultiPolygon).coordinates.map((coordinates) => ({ type: "Polygon" as const, coordinates }));
const owner = polys.map((g) => (Object.keys(KNOWN) as (keyof typeof KNOWN)[]).find((k) => inside(KNOWN[k] as unknown as number[], g)));
export function cityOf(p: [number, number]): DraftFile["closure"]["city"] { const i = polys.findIndex((g) => inside(p, g)); return i < 0 ? [] : [owner[i] ?? "new_taipei"]; }
