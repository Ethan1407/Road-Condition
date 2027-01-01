import type { DraftFile } from "../../../lib/draft.ts";
import type { EventDraft } from "../../../lib/event-draft.ts";
import type { EventPatch, Picked } from "../../../lib/review-store.ts";
import { answer, practice, refresh, refuse, store } from "../../../lib/review-server.ts";
export const dynamic = "force-dynamic";

export type ReviewAction = { action: "save" | "approve"; draft: DraftFile; rev: string } | { action: "reject"; id: string; rev: string; reason: string; duplicateOf?: string } | { action: "restore" | "reopen"; id: string } | { action: "create" } | { action: "not-duplicate"; id: string; other: string }
  | { action: "event-fill"; id: string; patch: EventPatch; source: string } | { action: "event-save"; draft: EventDraft; rev: string } | { action: "event-approve"; items: Picked } | { action: "event-reject"; items: Picked; reason: string } | { action: "event-restore" | "event-reopen"; id: string };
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
    else if (b.action === "not-duplicate") store.notDuplicate(b.id, b.other);
    else if (b.action === "create") id = store.create();
    else if (b.action === "event-fill") store.fillEvent(b.id, b.patch, b.source);
    else if (b.action === "event-save") store.saveEvent(b.draft, b.rev);
    else if (b.action === "event-approve") store.approveEvents(b.items);
    else if (b.action === "event-reject") store.rejectEvents(b.items, b.reason);
    else if (b.action === "event-restore") store.restoreEvent(b.id);
    else if (b.action === "event-reopen") store.reopenEvent(b.id);
    else throw new Error("不認得的動作");
    refresh(); return { ok: true, id };
  });
}
