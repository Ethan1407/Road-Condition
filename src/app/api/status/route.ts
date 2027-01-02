import { checkedSource } from "../../../lib/checked.ts";
import { noQuery } from "../../../lib/no-query.ts";
export const dynamic = "force-dynamic";
const load = checkedSource(async (url) => {
  const r = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(String(r.status)); return r.text();
});
/** 不接受任何參數；CDN 暫存 10 分鐘 */
export async function GET(req: Request) { const moved = noQuery(req); if (moved) return moved; const c = await load(); return Response.json(c, { headers: { "cache-control": `public, max-age=60, s-maxage=${c.at ? 600 : 60}` } }); }
