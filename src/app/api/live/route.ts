import { radioSource } from "../../../lib/live-radio.ts";
import type { LiveAll } from "../../../lib/live-types.ts";
import { liveSource } from "../../../lib/live.ts";
export const dynamic = "force-dynamic";

const get = (timeout: number) => async (url: string) => {
  const r = await fetch(url, { headers: { "user-agent": "TaiwanRoadClosureMap/0.1 (non-profit; live road closures)" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(String(r.status)); return r.text();
};
// 從 Vercel 常連不上警廣，所以只等 3 秒，免得拖住省道資料
const roads = liveSource(get(8000)), radio = radioSource(get(3000));
/** 不接受任何參數；CDN 也暫存，瀏覽人數不影響向來源抓取的次數 */
export async function GET() { const [a, b] = await Promise.all([roads(), radio()]), all: LiveAll = { roads: a, radio: b }; return Response.json(all, { headers: { "cache-control": `public, max-age=60, s-maxage=${a.state === "ok" && b.state === "ok" ? 300 : 60}` } }); }
