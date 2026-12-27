// /review 的伺服器端共用程式，只被 *.dev.ts 使用。
import { loadDataset } from "./dataset.ts";
import { publish } from "./publish.ts";
import { ReviewError, ReviewStore } from "./review-store.ts";

const root = process.env.REVIEW_ROOT ?? "data";
export const out = process.env.DATA_OUT ?? "public/data", practice = !!process.env.REVIEW_ROOT;
export const store = new ReviewStore(root);
/** 讓本機網站立刻看到審核結果 */
export const refresh = () => publish(loadDataset(root, { drafts: true }), out);

/** 就算檔案意外進了正式建置也不能用；開發時也只接受這台電腦、同一個網頁發出的請求 */
export function refuse(req: Request): Response | null {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const host = req.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return Response.json({ error: "只能從這台電腦使用" }, { status: 403 });
  if (req.method !== "GET" && (req.headers.get("origin") !== `http://${host}` || !req.headers.get("content-type")?.startsWith("application/json"))) return Response.json({ error: "拒絕其他網頁送來的請求" }, { status: 403 });
  return null;
}
export async function answer(run: () => unknown): Promise<Response> {
  try { return Response.json((await run()) ?? { ok: true }); } catch (e) {
    if (e instanceof ReviewError) return Response.json({ error: e.message }, { status: 409 });
    console.error(e); return Response.json({ error: `發生錯誤：${(e as Error).message}` }, { status: 500 });
  }
}
