// 本機審核工具的讀寫。只會動 root 底下的封路草稿、已核准和已退回的檔案。
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadDataset, split, type DataIndex } from "./dataset.ts";
import { draftSchema, inspect, newDraft, toClosure, toDraft, type DraftFile } from "./draft.ts";
import { closureSchema, eventSchema, id as idSchema, iso, type Closure } from "./schema.ts";
import { toIso, today } from "./time.ts";

const rejectedSchema = draftSchema.extend({ rejected: z.strictObject({ reason: z.string().max(300), at: iso, duplicateOf: idSchema.optional() }) });
export type Rejected = z.infer<typeof rejectedSchema>;
export type ReviewList = {
  today: string; practice: boolean;
  drafts: { rev: string; file: DraftFile }[]; approved: Closure[]; rejected: Rejected[]; events: { id: string; name: string; startDate: string }[];
  /** 格式有問題、無法打開的檔案 */
  broken: string[];
};
/** 訊息可以直接顯示給使用者 */
export class ReviewError extends Error {}
type Kind = "drafts/closures" | "closures" | "rejected/closures";

export class ReviewStore {
  private root: string; private now: () => number;
  constructor(root: string, now: () => number = Date.now) { this.root = root; this.now = now; }

  private file(kind: Kind, id: string) {
    if (!idSchema.safeParse(id).success || !/^\d{4}-/.test(id)) throw new ReviewError("編號格式不正確");
    return path.join(this.root, kind, id.slice(0, 4), `${id}.json`);
  }
  private write(file: string, v: unknown) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const text = JSON.stringify(v, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1,$2]") + "\n", tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, text); fs.renameSync(tmp, file);
  }
  private all<T>(dir: string, schema: z.ZodType<T>, broken: string[]): { value: T; rev: string }[] {
    const root = path.join(this.root, dir);
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).sort().flatMap((f) => {
      const text = fs.readFileSync(path.join(root, f), "utf8");
      try { const r = schema.safeParse(JSON.parse(text)); if (r.success) return [{ value: r.data, rev: hash(text) }]; } catch { /* 下面一起回報 */ }
      broken.push(`${dir}/${f.replaceAll("\\", "/")}`); return [];
    });
  }
  /** 讀草稿並確認和使用者打開時是同一版 */
  private current(id: string, rev: string): DraftFile {
    const file = this.file("drafts/closures", id);
    if (!fs.existsSync(file)) throw new ReviewError("這筆草稿已經不存在，請重新整理");
    const text = fs.readFileSync(file, "utf8");
    if (hash(text) !== rev) throw new ReviewError("這筆草稿的檔案已經變動，請重新整理後再改");
    return draftSchema.parse(JSON.parse(text));
  }
  private parse(d: unknown): DraftFile { const r = draftSchema.safeParse(d); if (!r.success) throw new ReviewError(z.prettifyError(r.error)); return r.data; }

  list(): ReviewList {
    const broken: string[] = [];
    return {
      today: today(this.now()), practice: false,
      drafts: this.all("drafts/closures", draftSchema, broken).map(({ value, rev }) => ({ rev, file: value })),
      approved: this.all("closures", closureSchema, broken).map((x) => x.value), rejected: this.all("rejected/closures", rejectedSchema, broken).map((x) => x.value),
      events: [...this.all("events", eventSchema, broken), ...this.all("drafts/events", eventSchema, broken)].map(({ value: e }) => ({ id: e.id, name: e.name, startDate: e.startDate })), broken,
    };
  }
  save(input: DraftFile, rev: string) { const d = this.parse(input); this.current(d.closure.id, rev); this.write(this.file("drafts/closures", d.closure.id), d); }

  approve(input: DraftFile, rev: string) {
    const d = this.parse(input), id = d.closure.id; this.current(id, rev);
    const { blocking } = inspect(d, { today: today(this.now()) });
    if (blocking.length) throw new ReviewError(`還不能核准：${blocking.join("；")}`);
    const c = toClosure(d, toIso(this.now()));
    if (!c.success) throw new ReviewError(z.prettifyError(c.error));
    const to = this.file("closures", id);
    if (fs.existsSync(to)) throw new ReviewError("已經有相同編號的封路，沒有覆蓋");
    this.write(to, c.data);
    // 用正式建置的規則再檢查一次，有問題就還原
    try { loadDataset(this.root, { drafts: false, allowTest: true }); } catch (e) { fs.unlinkSync(to); throw new ReviewError((e as Error).message); }
    fs.unlinkSync(this.file("drafts/closures", id));
  }
  reject(id: string, rev: string, reason: string, duplicateOf?: string) {
    const to = this.file("rejected/closures", id), d = this.current(id, rev);
    if (duplicateOf && !fs.existsSync(this.file("closures", duplicateOf))) throw new ReviewError(`找不到 ${duplicateOf}`);
    this.write(to, rejectedSchema.parse({ ...d, rejected: { reason: reason.trim().slice(0, 300), at: toIso(this.now()), ...(duplicateOf ? { duplicateOf } : {}) } }));
    fs.unlinkSync(this.file("drafts/closures", id));
  }
  private toDrafts(from: string, id: string, make: (v: unknown) => DraftFile) {
    const to = this.file("drafts/closures", id);
    if (!fs.existsSync(from)) throw new ReviewError("找不到這筆資料，請重新整理");
    if (fs.existsSync(to)) throw new ReviewError("已經有相同編號的草稿，請先處理那一筆");
    this.write(to, make(JSON.parse(fs.readFileSync(from, "utf8")))); fs.unlinkSync(from);
  }
  restore(id: string) { this.toDrafts(this.file("rejected/closures", id), id, (v) => { const { rejected, ...d } = rejectedSchema.parse(v); void rejected; return d; }); }
  /** 把已核准的移回草稿修改。重新核准前不會出現在正式網站 */
  reopen(id: string) {
    const by = this.list().approved.find((c) => c.supersedes?.includes(id));
    if (by) throw new ReviewError(`這筆已經被「${by.title}」取代，請先修改那一筆`);
    this.toDrafts(this.file("closures", id), id, (v) => toDraft(closureSchema.parse(v)));
  }
  create(): string {
    const day = today(this.now()); let n = 1, id: string;
    do id = `${day}-manual-${n++}`; while ((["drafts/closures", "closures", "rejected/closures"] as const).some((k) => fs.existsSync(this.file(k, id))));
    this.write(this.file("drafts/closures", id), newDraft(id, day)); return id;
  }
  publicData(): ReturnType<typeof split> & { index: DataIndex } { return split(loadDataset(this.root, { drafts: false, allowTest: true })); }
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
