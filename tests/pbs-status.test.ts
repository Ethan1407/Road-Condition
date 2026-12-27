import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { keeper } from "../scripts/collect/keep.ts";
import { toDraft } from "../src/lib/draft.ts";
import { nextPbs, pbsReminder } from "../src/lib/pbs-status.ts";
import { ms } from "../src/lib/time.ts";
import { closure } from "./helpers.ts";
const T = "2026-12-27T10:00:00+08:00", ok = nextPbs(null, { at: T, count: 5, skipped: {}, updates: [] }), H = 3600_000;
describe("警廣更新提醒", () => {
  it("兩天內不提醒，超過才提醒", () => { expect(pbsReminder(ok, ms(T) + 48 * H)).toBeNull(); expect(pbsReminder(ok, ms(T) + 49 * H)).toContain("2 天沒有更新"); expect(pbsReminder(null, ms(T))).toContain("還沒有抓過"); });
  it("失敗時保留上次成功的時間，並說明原因", () => { const s = nextPbs(ok, { at: "2026-12-28T10:00:00+08:00", error: "逾時" }); expect(s).toMatchObject({ okAt: T, count: 5 }); expect(pbsReminder(s, ms(T) + 24 * H)).toContain("逾時"); expect(pbsReminder(s, ms(T) + 72 * H)).toContain("3 天"); expect(pbsReminder(nextPbs(s, { at: T, count: 5, skipped: {}, updates: [] }), ms(T))).toBeNull(); });
});
it("既有草稿不覆蓋、內容變了只提醒；退回過的不再產生", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "keep-")), d = (id: string, excerpt: string) => ({ ...toDraft(closure({ id })), excerpt }), D = path.join(root, "drafts/closures/2026/2026-12-27-pbs-1.json");
  try {
    const a = keeper(root); a.keep(d("2026-12-27-pbs-1", "甲")); expect(a.out.added).toBe(1);
    const b = keeper(root); b.keep(d("2026-12-28-pbs-1", "乙")); expect(b.out).toMatchObject({ added: 0, kept: 1, updates: [{ id: "2026-12-27-pbs-1" }] }); expect(fs.readFileSync(D, "utf8")).toContain("甲");
    fs.mkdirSync(path.join(root, "rejected/closures/2026"), { recursive: true }); fs.renameSync(D, path.join(root, "rejected/closures/2026/2026-12-27-pbs-1.json"));
    const c = keeper(root); c.keep(d("2026-12-27-pbs-1", "丙")); expect(c.out).toMatchObject({ added: 0, kept: 1 }); expect(fs.existsSync(D)).toBe(false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
