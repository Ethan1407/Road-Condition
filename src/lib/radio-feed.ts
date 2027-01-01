// 警廣從 GitHub 和 Vercel 都連不上，由台灣的電腦整理後送到 live-data 分支。這裡定義那個檔案的格式，產生和讀取共用。
import { z } from "zod";
import { readRadio } from "./live-radio.ts";
import { reason, shared } from "./live.ts";
import { FEED, LIVE, RADIO, type Live, type LiveItem } from "./live-types.ts";
import { COUNTY_CODES, type CountyCode } from "./counties.ts";
import { ms, toIso } from "./time.ts";

const RAW = "https://raw.githubusercontent.com/Ethan1407/Road-Condition";
export const RADIO_FILE = `${RAW}/live-data/radio.json`, TDX_FILE = `${RAW}/main/data/status/tdx-live.json`;
const PHONE = /(?:\+?886[-\s]?|(?<!\d)0)\d{1,3}[-\s)]?\s?\d{3,4}[-\s]?\d{3,4}(?!\d)|[\w.+-]+@[\w-]+\.[a-z]{2,}/i;
const text = (max: number) => z.string().max(max).refine((s) => !PHONE.test(s), "可能含有電話或信箱").refine((s) => !/[<>]/.test(s), "不該有網頁標籤"), time = z.iso.datetime({ offset: true });
const item = z.strictObject({
  id: z.string().regex(/^(pbs|tdx)-[\w-]{1,60}$/), title: text(60).min(1), area: text(40), reason: text(120), kind: text(20), start: time, end: time.nullable(), updatedAt: time,
  point: z.tuple([z.number().min(118).max(123), z.number().min(21).max(27)]).nullable(), county: z.string().refine((c) => (COUNTY_CODES as readonly string[]).includes(c)).transform((c) => c as CountyCode).nullable(),
});
export const feedSchema = z.strictObject({ v: z.literal(1), fetchedAt: time, dataAt: time, items: z.array(item).max(500) });
export type Feed = z.infer<typeof feedSchema>;

/** 只留公里數、種類和是否不通，不送出通報原文 */
export function brief(i: LiveItem): LiveItem {
  const km = [...i.reason.matchAll(/(\d{1,3}(?:\.\d+)?)\s*(?:公里|[Kk](?![a-z]))/g)].slice(0, 2).map((m) => m[1]!), what = i.title.split(" ").at(-1)!;
  return { ...i, reason: `${km.length ? `${km.join("、")} 公里處，` : ""}${what}，${i.kind}` };
}
/** 警廣原始資料 → 要送出的檔案。資料過舊、格式改了、含電話都會丟出錯誤 */
export function radioFeed(raw: unknown, now: number): Feed { const { dataAt, items } = readRadio(raw, now); return feedSchema.parse({ v: 1, fetchedAt: toIso(now), dataAt, items: items.map(brief) }); }
/** 送出的檔案 → 網站的即時狀況。抓取時間和來源最新通報的時間都要檢查 */
export function readFeedFile(raw: string, now: number, via: "relay" | "tdx"): Live {
  const f = feedSchema.parse(JSON.parse(raw)), age = now - ms(f.fetchedAt); if (age > FEED.deadMs || age < -LIVE.keepMs) throw new Error("抓取時間過舊");
  if (via === "relay" && now - ms(f.dataAt) > RADIO.staleMs) throw new Error("資料過舊");
  return { state: "ok", dataAt: f.dataAt, fetchedAt: f.fetchedAt, via, items: f.items };
}
type Get = (url: string) => Promise<string>;
/** 依序：直接連警廣 → 台灣的電腦送出的檔案 → TDX（沒有金鑰時沒有這個檔案）。都不行就是無法取得，不能當成沒有坍方 */
export const radioSource = (get: Get, clock: () => number = Date.now) => shared(async () => {
  const why: string[] = [];
  try { return { state: "ok", ...readRadio(JSON.parse(await get(RADIO.feed)), clock()) }; } catch (e) { why.push(`直連 ${reason(e)}`); }
  try { return readFeedFile(await get(RADIO_FILE), clock(), "relay"); } catch (e) { why.push(`轉送檔 ${reason(e)}`); }
  try { return readFeedFile(await get(TDX_FILE), clock(), "tdx"); } catch (e) { why.push(`TDX ${reason(e)}`); }
  console.error(`警廣即時通報抓取失敗：${why.join("；")}`); return { state: "unavailable" };
}, clock);
