// 讀取 build-data 產生的檔案。只在伺服器元件使用。
import fs from "node:fs";
import { firstItem, type FirstItem } from "./closure-text.ts";
import { activeBetween, arrangeSpan, RANGES } from "./closures.ts";
import type { DataIndex } from "./dataset.ts";
import type { Closure, SportsEvent } from "./schema.ts";
import { addDays, today } from "./time.ts";
const read = <T,>(f: string): T => JSON.parse(fs.readFileSync(process.env.NODE_ENV === "development" && process.env.DATA_OUT ? `${/* turbopackIgnore: true */ process.cwd()}/${process.env.DATA_OUT}/${f}` : `${process.cwd()}/public/data/${f}`, "utf8")) as T;
export const publishedIndex = () => read<DataIndex>("index.json");
export const publishedEvents = () => publishedIndex().eventMonths.flatMap((m) => read<SportsEvent[]>(`events/${m}.json`));
export const publishedClosures = (eventId: string) => allClosures().filter((c) => c.eventId === eventId);
export function allClosures(): Closure[] {
  const all = Object.entries(publishedIndex().regions).flatMap(([r, f]) => [...f.months, ...(f.open ? ["open"] : [])].flatMap((m) => read<Closure[]>(`closures/${r}/${m}.json`)));
  return [...new Map(all.map((c) => [c.id, c])).values()]; // 跨月、跨區的封路會出現在好幾個檔案
}
/** 建置當下起，未來半年的前幾筆封路 */
export function firstClosures(now = Date.now()): FirstItem[] {
  const { soon, rest } = arrangeSpan(activeBetween(allClosures().filter((c) => c.verification === "verified"), now, addDays(today(now), RANGES.half[1] - 1)), now);
  return [...soon, ...rest].slice(0, 5).map(firstItem);
}
