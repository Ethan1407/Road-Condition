import { liveSource } from "../../../lib/live.ts";
export const dynamic = "force-dynamic";

const get = async (url: string) => {
  const r = await fetch(url, { headers: { "user-agent": "TaiwanRoadClosureMap/0.1 (non-profit; live road closures)" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(String(r.status)); return r.text();
};
const live = liveSource(get);
/** 不接受任何參數；CDN 也暫存，瀏覽人數不影響向來源抓取的次數 */
export async function GET() { const l = await live(); return Response.json(l, { headers: { "cache-control": `public, max-age=60, s-maxage=${l.state === "ok" ? 300 : 60}` } }); }
