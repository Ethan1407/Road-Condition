// 本機審核工具的讀寫。只會動 root 底下的封路草稿、已核准和已退回的檔案。
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadDataset, split, type DataIndex } from "./dataset.ts";
import { draftSchema, inspect, newDraft, toClosure, toDraft, type DraftFile } from "./draft.ts";
import { eventDraftSchema, inspectEvent, type CollectStatus, type EventDraft } from "./event-draft.ts";
import { findDuplicates, type Duplicate } from "./duplicates.ts";
import { mergeStatus, type LocalStatus, type TdxStatus } from "./closure-status.ts";
import { staleClosures, type LinkStatus } from "./link-check.ts";
import type { MissingStatus } from "./missing.ts";
import type { PbsStatus } from "./pbs-status.ts";
import { closureSchema, eventSchema, id as idSchema, iso, type Closure, type SportsEvent } from "./schema.ts";
import { toIso, today } from "./time.ts";

const rejectedSchema = draftSchema.extend({ rejected: z.strictObject({ reason: z.string().max(300), at: iso, duplicateOf: idSchema.optional() }) });
const rejectedEventSchema = eventDraftSchema.extend({ rejected: z.strictObject({ reason: z.string().max(300), at: iso }) });
/** 嚴格限制欄位，貼上的原文不可能混進來 */
const eventPatchSchema = z.strictObject({ startTime: eventSchema.shape.startTime, distances: z.array(z.string().min(1).max(30)).min(1).max(20).optional(), organizer: z.string().min(1).max(80).optional(), registrationUrl: z.url({ protocol: /^https?$/ }).max(500).optional() });
export type EventPatch = z.infer<typeof eventPatchSchema>;
export type Rejected = z.infer<typeof rejectedSchema>;
export type ReviewList = {
  today: string; practice: boolean;
  drafts: { rev: string; file: DraftFile }[]; approved: Closure[]; rejected: Rejected[]; events: { id: string; name: string; startDate: string }[];
  eventDrafts: { rev: string; file: EventDraft }[]; approvedEvents: SportsEvent[]; rejectedEvents: z.infer<typeof rejectedEventSchema>[];
  status: CollectStatus | null; closureStatus: ClosureStatus | null; pbs: PbsStatus | null; /** 自動重查缺資料活動的結果 */ missing: MissingStatus | null; /** 每週連結檢查的結果 */ links: LinkStatus | null; /** 沒有結束日、超過 90 天沒有重新確認 */ stale: { id: string; title: string; verifiedAt: string }[]; /** 使用者的電腦自己抓的來源 */ local: LocalStatus | null; now: number;
  /** 已經自動公開、標成「未確認」的封路編號 */
  unverified: string[];
  /** 可能重複的已核准封路 */
  duplicates: Duplicate[];
  /** 格式有問題、無法打開的檔案 */
  broken: string[];
};
export type ClosureStatus = { at: string; /** 上次成功檢查的時間 */ okAt?: string; sources: CollectStatus["sources"]; skipped: Record<string, number>; updates: { id: string; title: string }[]; leads: { title: string; url: string; date: string; from?: string }[];
  /** 賽前比對：checks 是找到的官方公告，waiting 是兩週內要比賽、還沒看到公告的 */
  official?: { checks: { event: string; date: string; title: string; url: string; from: string; diffs: string[] }[]; waiting: { id: string; name: string; date: string }[] } };
export type Picked = { id: string; rev: string }[];
/** 訊息可以直接顯示給使用者 */
export class ReviewError extends Error {}
type Kind = "unverified" | `${"drafts/" | "" | "rejected/"}${"closures" | "events"}`;

export class ReviewStore {
  private root: string; private now: () => number;
  constructor(root: string, now: () => number = Date.now) { this.root = root; this.now = now; }

  private file(kind: Kind, id: string) {
    if (typeof id !== "string" || !idSchema.safeParse(id).success || !/^\d{4}-/.test(id)) throw new ReviewError("編號格式不正確");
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
    const broken: string[] = [], events = this.all("events", eventSchema, broken).map((x) => x.value), eventDrafts = this.all("drafts/events", eventDraftSchema, broken).map(({ value, rev }) => ({ rev, file: value }));
    const approved = this.all("closures", closureSchema, broken).map((x) => x.value);
    return {
      today: today(this.now()), practice: false, duplicates: findDuplicates(approved),
      drafts: this.all("drafts/closures", draftSchema, broken).map(({ value, rev }) => ({ rev, file: value })),
      approved, rejected: this.all("rejected/closures", rejectedSchema, broken).map((x) => x.value),
      events: [...events, ...eventDrafts.map((d) => d.file.event)].sort((a, b) => a.startDate.localeCompare(b.startDate)).map((e) => ({ id: e.id, name: e.name, startDate: e.startDate })),
      eventDrafts, approvedEvents: events, rejectedEvents: this.all("rejected/events", rejectedEventSchema, broken).map((x) => x.value), status: this.status("events"), closureStatus: mergeStatus(this.status("closures"), this.status("closures-local"), this.status<TdxStatus>("tdx")), local: this.status("closures-local"), pbs: this.status("pbs"), missing: this.status("missing"), links: this.status("links"), stale: staleClosures(approved, this.now()).map((c) => ({ id: c.id, title: c.title, verifiedAt: c.verifiedAt! })), now: this.now(), unverified: this.all("unverified", closureSchema, broken).map((x) => x.value.id), broken,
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
    fs.unlinkSync(this.file("drafts/closures", id)); this.withdraw(id);
  }
  /** 核准或退回後，不再以「未確認」公開 */
  private withdraw(id: string) { const f = this.file("unverified", id); if (fs.existsSync(f)) fs.unlinkSync(f); }
  reject(id: string, rev: string, reason: string, duplicateOf?: string) {
    const to = this.file("rejected/closures", id), d = this.current(id, rev);
    if (duplicateOf && !fs.existsSync(this.file("closures", duplicateOf))) throw new ReviewError(`找不到 ${duplicateOf}`);
    this.write(to, rejectedSchema.parse({ ...d, rejected: { reason: reason.trim().slice(0, 300), at: toIso(this.now()), ...(duplicateOf ? { duplicateOf } : {}) } }));
    fs.unlinkSync(this.file("drafts/closures", id)); this.withdraw(id);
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
  /** 確認過是不同的管制，之後不再提醒 */
  notDuplicate(id: string, other: string) {
    const file = this.file("closures", id); if (!fs.existsSync(file) || !fs.existsSync(this.file("closures", other)) || id === other) throw new ReviewError("找不到這筆資料，請重新整理");
    const c = closureSchema.parse(JSON.parse(fs.readFileSync(file, "utf8"))); this.write(file, { ...c, notDuplicates: [...new Set([...(c.notDuplicates ?? []), other])] });
  }
  private status<T>(name: string): T | null { try { return JSON.parse(fs.readFileSync(path.join(this.root, "status", `${name}.json`), "utf8")) as T; } catch { return null; } }

  private currentEvent(id: string, rev: string): EventDraft {
    const file = this.file("drafts/events", id); if (!fs.existsSync(file)) throw new ReviewError("這筆活動草稿已經不存在，請重新整理");
    const text = fs.readFileSync(file, "utf8"); if (hash(text) !== rev) throw new ReviewError("這筆活動草稿已經變動，請重新整理");
    return eventDraftSchema.parse(JSON.parse(text));
  }
  /** 存檔代表使用者看過並改好了，之後自動收集不會覆蓋 */
  saveEvent(input: EventDraft, rev: string) {
    const r = eventDraftSchema.safeParse({ ...input, edited: true }); if (!r.success) throw new ReviewError(z.prettifyError(r.error));
    this.currentEvent(r.data.event.id, rev); this.write(this.file("drafts/events", r.data.event.id), r.data);
  }
  /** 整批核准：先全部檢查，有任何一筆不行就都不動 */
  approveEvents(items: Picked) {
    if (!Array.isArray(items) || !items.length) throw new ReviewError("沒有選取活動");
    const day = today(this.now()), list = items.map(({ id, rev }) => this.currentEvent(id, rev));
    for (const d of list) { const { blocking } = inspectEvent(d, day); if (blocking.length) throw new ReviewError(`「${d.event.name}」還不能核准：${blocking.join("；")}`); if (fs.existsSync(this.file("events", d.event.id))) throw new ReviewError(`「${d.event.name}」已經有相同編號的活動，沒有覆蓋`); }
    const written: string[] = [];
    try { for (const d of list) { const to = this.file("events", d.event.id); written.push(to); this.write(to, d.event); } loadDataset(this.root, { drafts: false, allowTest: true }); }
    catch (e) { for (const f of written) if (fs.existsSync(f)) fs.unlinkSync(f); throw new ReviewError((e as Error).message); }
    for (const d of list) fs.unlinkSync(this.file("drafts/events", d.event.id));
  }
  rejectEvents(items: Picked, reason: string) {
    if (!Array.isArray(items) || !items.length) throw new ReviewError("沒有選取活動");
    const list = items.map(({ id, rev }) => this.currentEvent(id, rev)), rejected = { reason: String(reason).trim().slice(0, 300), at: toIso(this.now()) };
    for (const d of list) { this.write(this.file("rejected/events", d.event.id), rejectedEventSchema.parse({ ...d, rejected })); fs.unlinkSync(this.file("drafts/events", d.event.id)); }
  }
  private toEventDraft(kind: "events" | "rejected/events", id: string, make: (v: unknown) => EventDraft) {
    const from = this.file(kind, id), to = this.file("drafts/events", id); if (!fs.existsSync(from)) throw new ReviewError("找不到這筆活動，請重新整理");
    if (fs.existsSync(to)) throw new ReviewError("已經有相同編號的活動草稿，請先處理那一筆"); this.write(to, make(JSON.parse(fs.readFileSync(from, "utf8")))); fs.unlinkSync(from);
  }
  restoreEvent(id: string) { this.toEventDraft("rejected/events", id, (v) => { const { rejected, ...d } = rejectedEventSchema.parse(v); void rejected; return d; }); }
  reopenEvent(id: string) { this.toEventDraft("events", id, (v) => ({ issues: [], edited: true, event: eventSchema.parse(v) })); }
  /** 補已核准活動的空白欄位。已經有的內容不會被改掉，來源要一起記下 */
  fillEvent(id: string, input: EventPatch, sourceUrl: string) {
    const p = eventPatchSchema.safeParse(input); if (!p.success) throw new ReviewError(z.prettifyError(p.error)); if (!Object.keys(p.data).length) throw new ReviewError("沒有要補的資料");
    const file = this.file("events", id); if (!fs.existsSync(file)) throw new ReviewError("找不到這筆活動，請重新整理");
    const text = fs.readFileSync(file, "utf8"), e = eventSchema.parse(JSON.parse(text)), { registrationUrl, ...rest } = p.data;
    if ((rest.startTime && e.startTime) || (rest.distances && e.distances.length) || (rest.organizer && e.organizer) || (registrationUrl && e.registration.url)) throw new ReviewError("這個欄位已經有資料，請用「修改」");
    let name: string; try { name = new URL(sourceUrl).host.replace(/^www\./, ""); } catch { throw new ReviewError("請填資料來源網址"); }
    const next = eventSchema.safeParse({ ...e, ...rest, registration: { ...e.registration, ...(registrationUrl ? { url: registrationUrl } : {}) }, sources: e.sources.some((s) => s.url === sourceUrl) ? e.sources : [...e.sources, { name, url: sourceUrl, fetchedAt: toIso(this.now()) }] });
    if (!next.success) throw new ReviewError(z.prettifyError(next.error)); this.write(file, next.data);
    try { loadDataset(this.root, { drafts: false, allowTest: true }); } catch (err) { fs.writeFileSync(file, text); throw new ReviewError((err as Error).message); }
  }
  create(): string {
    const day = today(this.now()); let n = 1, id: string;
    do id = `${day}-manual-${n++}`; while ((["drafts/closures", "closures", "rejected/closures"] as const).some((k) => fs.existsSync(this.file(k, id))));
    this.write(this.file("drafts/closures", id), newDraft(id, day)); return id;
  }
  publicData(): ReturnType<typeof split> & { index: DataIndex } { return split(loadDataset(this.root, { drafts: false, allowTest: true })); }
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
