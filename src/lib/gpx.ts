// GPX 解析。只在瀏覽器（Web Worker）裡執行，不會把內容送出去。
import distance from "@turf/distance";
import { SaxesParser } from "saxes";
import { CHECK } from "./check-config.ts";

export type LngLat = [number, number];
export type Route = {
  name: string | null;
  /** 每段各自連續，段與段之間沒有資料，不能連成直線 */
  pieces: LngLat[][];
  /** 第 after 段結束後中斷的直線距離 */
  gaps: { after: number; meters: number }[];
  notices: string[];
};
/** 訊息可以直接顯示給使用者 */
export class GpxError extends Error {}
export const meters = (a: LngLat, b: LngLat) => distance(a, b, { units: "meters" });

function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  const declared = /^[^>]*?encoding=["']([\w-]+)["']/.exec(new TextDecoder("latin1").decode(b.subarray(0, 200)))?.[1];
  try { return new TextDecoder(declared && !/^utf-?16/i.test(declared) ? declared : "utf-8").decode(b); } catch { return new TextDecoder().decode(b); }
}
const coord = (s: string | undefined, max: number) => { const n = s?.trim() ? Number(s) : NaN; return Math.abs(n) <= max ? n : NaN; };

export function parseGpx(bytes: Uint8Array): Route {
  if (bytes.length > CHECK.maxBytes) throw new GpxError("檔案超過 10 MB，請先縮小或分成幾個檔案。");
  const text = decode(bytes);
  if (!text.trim()) throw new GpxError("這個檔案是空的。");

  const tracks: LngLat[][][] = [], routes: LngLat[][][] = [], names: Record<string, string> = {}, path: string[] = [];
  let root: string | null = null, segment: LngLat[] | null = null, buffer = "", bad = 0;
  const parser = new SaxesParser();
  const local = (n: string) => n.slice(n.indexOf(":") + 1).toLowerCase();
  parser.on("error", (e) => { throw e; });
  parser.on("opentag", (t) => {
    const n = local(t.name); root ??= n; path.push(n); buffer = "";
    if (n === "trk") tracks.push([]);
    else if (n === "trkseg") { segment = []; tracks.at(-1)?.push(segment); }
    else if (n === "rte") { segment = []; routes.push([segment]); }
    else if ((n === "trkpt" || n === "rtept") && segment) {
      const a = t.attributes as Record<string, string>, lat = coord(a.lat, 90), lon = coord(a.lon, 180);
      if (Number.isNaN(lat) || Number.isNaN(lon)) bad++; else segment.push([lon, lat]);
    }
  });
  const onText = (s: string) => { if (path.at(-1) === "name") buffer += s; };
  parser.on("text", onText); parser.on("cdata", onText);
  parser.on("closetag", () => {
    const n = path.pop(), parent = path.at(-1);
    if (n === "name" && (parent === "trk" || parent === "rte" || parent === "metadata") && buffer.trim()) names[parent] ??= buffer.trim().slice(0, 200);
  });
  let written = false;
  try { parser.write(text); written = true; parser.close(); } catch {
    if (root !== "gpx") throw new GpxError("這不是 GPX 檔。");
    throw new GpxError(written ? "GPX 檔不完整，可能沒有下載完，請重新匯出。" : "GPX 檔已損壞，無法讀取，請重新匯出。");
  }
  if (root !== "gpx") throw new GpxError("這不是 GPX 檔。");

  const notices: string[] = [], hasTrack = tracks.some((t) => t.some((s) => s.length > 1)), hasRoute = routes.some((r) => r[0]!.length > 1);
  const used = (hasTrack ? tracks : routes).filter((t) => t.some((s) => s.length > 1)), pieces: LngLat[][] = [];
  for (const s of used.flat()) {
    let piece: LngLat[] = [];
    for (const p of s) { if (piece.length && meters(piece.at(-1)!, p) > CHECK.breakM) { if (piece.length > 1) pieces.push(piece); piece = []; } piece.push(p); }
    if (piece.length > 1) pieces.push(piece);
  }
  if (!pieces.length) throw new GpxError(used.length ? "路線上的點相距都超過 1 公里，無法比對。請改匯出成軌跡（track）再試。" : "檔案裡沒有路線，可能只有地標。");
  if (hasTrack && hasRoute) notices.push("檔案同時有軌跡和規劃路線，這裡只檢查軌跡。");
  if (used.length > 1) notices.push(`檔案裡有 ${used.length} 條路線，依檔案順序接續計算里程和時間。`);
  if (bad) notices.push(`有 ${bad} 個點的座標無效，已略過。`);
  const gaps = pieces.slice(1).flatMap((p, i) => { const m = meters(pieces[i]!.at(-1)!, p[0]!); return m > CHECK.nearM ? [{ after: i, meters: m }] : []; });
  return { name: (hasTrack ? names.trk : names.rte) ?? names.metadata ?? null, pieces, gaps, notices };
}
