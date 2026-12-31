// 重查缺資料的活動時要讀哪些網頁。
import type { SportsEvent } from "../../src/lib/schema.ts";
/** 很多活動共用的網址是列表，裡面的時間分不出是哪一場 */
export function pagesOf(e: SportsEvent, all: readonly SportsEvent[]): string[] {
  const mine = (x: SportsEvent) => [x.officialUrl, ...x.sources.map((s) => s.url)].filter((u) => u !== undefined);
  return [...new Set(mine(e))].filter((u) => new URL(u).pathname.length + new URL(u).search.length > 1 && all.filter((x) => mine(x).includes(u)).length === 1).slice(0, 4);
}
export const pageText = (html: string): string => html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d|\/td|\/section)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&(?:lt|gt|quot|#39);/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n");
