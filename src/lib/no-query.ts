/** 這些介面不收參數。加了參數就轉到沒有參數的網址，不會每次都執行抓取，也不會繞過 CDN 暫存 */
export function noQuery(req: Request): Response | null {
  const u = new URL(req.url); if (!req.url.includes("?")) return null;
  return new Response(null, { status: 308, headers: { location: u.pathname, "cache-control": "public, max-age=86400, s-maxage=86400" } });
}
