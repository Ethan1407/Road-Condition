// 讀取 build-data 產生的檔案。只在伺服器元件使用。
import fs from "node:fs";
import type { DataIndex } from "./dataset.ts";
import type { Closure, SportsEvent } from "./schema.ts";
const read = <T,>(f: string): T => JSON.parse(fs.readFileSync(process.env.NODE_ENV === "development" && process.env.DATA_OUT ? `${/* turbopackIgnore: true */ process.cwd()}/${process.env.DATA_OUT}/${f}` : `${process.cwd()}/public/data/${f}`, "utf8")) as T;
export const publishedIndex = () => read<DataIndex>("index.json");
export const publishedEvents = () => publishedIndex().eventMonths.flatMap((m) => read<SportsEvent[]>(`events/${m}.json`));
export function publishedClosures(eventId: string): Closure[] {
  const files = [...publishedIndex().closureMonths.map((m) => `closures/${m}.json`), "closures/open.json"];
  const all = files.flatMap((f) => read<Closure[]>(f)).filter((c) => c.eventId === eventId);
  return [...new Map(all.map((c) => [c.id, c])).values()]; // 跨月的封路會出現在兩個檔案
}
