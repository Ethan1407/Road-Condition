// 練習模式的網站資料。不放進 public/，才不會被打包到正式網站。
import fs from "node:fs";
import path from "node:path";
import { out, refuse } from "../../../../../lib/review-server.ts";
export const dynamic = "force-dynamic";
export async function GET(req: Request, { params }: { params: Promise<{ file: string[] }> }) {
  const no = refuse(req); if (no) return no;
  const rel = (await params).file.join("/"), file = path.join(out, rel);
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+){0,2}\.(json|ics)$/.test(rel) || !fs.existsSync(file)) return new Response(null, { status: 404 });
  return new Response(fs.readFileSync(file), { headers: { "content-type": rel.endsWith(".ics") ? "text/calendar; charset=utf-8" : "application/json" } });
}
