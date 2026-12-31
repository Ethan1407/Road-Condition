// 從簡章文字裡找出時間、距離、路段和網址。只整理成候選，要人核對後才會存。貼上的原文不會送出瀏覽器，也不會存檔。
export type Found = { times: { time: string; label: string; near: string }[]; distances: string[]; roads: string[]; urls: string[]; years: number[]; /** 最可能的起跑時間 */ start: string | null };
const uniq = <T,>(xs: T[]) => [...new Set(xs)], LIMIT = 200_000;
const half = (s: string) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, " ");
const CLOCK = /(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|晚間|AM|PM)?\s*(\d{1,2})\s*(?:[::]\s*(\d{2})|[時點]\s*(?:(\d{1,2})\s*分|(半))?)\s*(AM|PM)?/gi;
const LABELS = [["起跑", /起跑|鳴槍|開跑|出發|下水|開始比賽|競賽開始/], ["管制", /管制|封閉|封路|改道/], ["報到", /報到|集合|檢錄/], ["結束", /關門|結束|閉幕|頒獎/]] as const;
export function extract(raw: string): Found {
  const text = half(raw.slice(0, LIMIT)), times: Found["times"] = [];
  for (const line of text.split(/\n|。|;/)) for (const m of line.matchAll(CLOCK)) {
    let h = Number(m[2]); const min = Number(m[3] ?? m[4] ?? (m[5] ? 30 : 0)), half12 = `${m[1] ?? ""}${m[6] ?? ""}`;
    if (/下午|傍晚|晚上|晚間|PM/i.test(half12) && h < 12) h += 12; else if (/凌晨|AM/i.test(half12) && h === 12) h = 0;
    const time = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`; if (h > 23 || min > 59) continue;
    // 看時間前後最近的字判斷是起跑、報到還是管制
    const at = m.index, near = line.slice(Math.max(0, at - 18), at + m[0].length + 14).trim(), before = line.slice(Math.max(0, at - 18), at), after = line.slice(at + m[0].length, at + m[0].length + 14);
    const score = LABELS.map(([k, re]) => { const b = [...before.matchAll(new RegExp(re.source, "g"))].at(-1), a = re.exec(after); return [k, Math.min(b ? before.length - b.index : 99, a ? a.index + 1 : 99)] as const; }).sort((a, b) => a[1] - b[1])[0]!;
    const label = score[1] < 99 ? score[0] : "其他"; if (!times.some((t) => t.time === time && t.label === label)) times.push({ time, label, near });
  }
  const distances = uniq([...text.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d{1,4})?)\s*(?:公里(?!處)|KM\b|K\b(?!\+))/gi)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 999)).sort((a, b) => b - a).map((n) => `${n}K`).slice(0, 20);
  const roads = uniq([...text.matchAll(/([\p{Script=Han}\d]{1,12}?(?:大道|路|街|線|橋)(?:[一二三四五六七八九十]段)?)\s*[((]\s*([^(())\n]{2,30}?[至到~-][^(())\n]{2,30}?)\s*[))]/gu)].map((m) => `${m[1]!.replace(/^.*(?:管制|封閉|路線|\d\s*[時分])/, "").replace(/^[於在及和與的]+/, "")}(${m[2]!.trim()})`)).slice(0, 60);
  const urls = uniq([...raw.matchAll(/https?:\/\/[^\s"'<>()（）、，。〕】]+/g)].map((m) => m[0])).slice(0, 20);
  const years = uniq([...text.matchAll(/(?<!\d)(20\d\d|1[0-3]\d)\s*(?:年|[/.-]\s*\d{1,2}\s*[/.-])/g)].map((m) => Number(m[1])).map((y) => (y < 1911 ? y + 1911 : y))).sort();
  return { times, distances, roads, urls, years, start: times.filter((t) => t.label === "起跑").map((t) => t.time).sort()[0] ?? null };
}
