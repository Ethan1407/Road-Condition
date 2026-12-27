import type { DraftFile } from "../../../lib/draft.ts";
import { answer, practice, refresh, refuse, store } from "../../../lib/review-server.ts";
export const dynamic = "force-dynamic";

export type ReviewAction = { action: "save" | "approve"; draft: DraftFile; rev: string } | { action: "reject"; id: string; rev: string; reason: string; duplicateOf?: string } | { action: "restore" | "reopen"; id: string } | { action: "create" };
export const GET = (req: Request) => refuse(req) ?? answer(() => ({ ...store.list(), practice }));
export async function POST(req: Request) {
  const no = refuse(req); if (no) return no;
  return answer(async () => {
    const b = (await req.json()) as ReviewAction; let id: string | undefined;
    if (b.action === "save") store.save(b.draft, b.rev);
    else if (b.action === "approve") store.approve(b.draft, b.rev);
    else if (b.action === "reject") store.reject(b.id, b.rev, b.reason, b.duplicateOf);
    else if (b.action === "restore") store.restore(b.id);
    else if (b.action === "reopen") store.reopen(b.id);
    else if (b.action === "create") id = store.create();
    else throw new Error("不認得的動作");
    refresh(); return { ok: true, id };
  });
}
