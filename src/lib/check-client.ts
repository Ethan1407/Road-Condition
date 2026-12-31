// 和路線檢查 Worker 溝通。每次工作都有編號，只採用最新一次的結果；Worker 沒有回應時會重開，並把路線重新交給它。
import type { Reply, Request } from "../workers/check.worker.ts";

type Without<T> = T extends { id: number } ? Omit<T, "id"> : never;
export type Ask = Without<Exclude<Request, { type: "load" }>>;
/** retry：不是檔案的問題，再試一次可能就會好 */
export type Failed = { error: string; retry: boolean };
export type Answer<T extends Reply> = Exclude<T, { error: string }> | Failed | "stale";
type Port = Pick<Worker, "postMessage" | "terminate"> & { onmessage: ((e: MessageEvent<Reply>) => void) | null; onerror: ((e: ErrorEvent) => void) | null; onmessageerror: ((e: MessageEvent) => void) | null };
type Job = { kind: "load"; read: () => Promise<ArrayBuffer>; done: (r: Reply | Failed | "stale") => void } | { kind: "check" | "compare"; ask: Ask; done: (r: Reply | Failed | "stale") => void };
const ORDER = ["load", "check", "compare"] as const;
export const TIMEOUT_MS = 15_000;
const LOST: Failed = { error: "路線檢查程式載入失敗，可能是網路中斷或瀏覽器太舊。", retry: true }, SLOW: Failed = { error: "超過 15 秒沒有完成檢查。", retry: true }, UNREADABLE: Failed = { error: "無法讀取這個檔案，請重新選擇。", retry: true };

export function checkClient(make: () => Port, timeoutMs = TIMEOUT_MS) {
  let worker: Port | null = null, id = 0, busy = false, loaded = false, read: (() => Promise<ArrayBuffer>) | null = null, dead: ((f: Failed) => void) | null = null;
  const queue = new Map<Job["kind"], Job>(), latest = new Map<Job["kind"], Job>();
  const stop = (why: Failed) => { worker?.terminate(); worker = null; loaded = false; dead?.(why); };

  /** 送一則訊息給 Worker，等同一個編號的回覆 */
  const post = (m: Without<Request>, move: Transferable[] = []) => new Promise<Reply | Failed>((resolve) => {
    const mine = ++id, timer = setTimeout(() => stop(SLOW), timeoutMs), end = (r: Reply | Failed) => { clearTimeout(timer); dead = null; resolve(r); };
    dead = end;
    try {
      if (!worker) { worker = make(); worker.onerror = () => stop(LOST); worker.onmessageerror = () => stop(LOST); }
      worker.onmessage = (e) => { if (e.data.id === mine) end(e.data); };
      worker.postMessage({ ...m, id: mine } as Request, move);
    } catch { stop(LOST); }
  });
  const load = async (from: () => Promise<ArrayBuffer>): Promise<Reply | Failed> => {
    let bytes: ArrayBuffer; loaded = false;
    try { bytes = await from(); } catch { return UNREADABLE; }
    const r = await post({ type: "load", bytes }, [bytes]); loaded = "route" in r; return r;
  };
  const run = async (job: Job): Promise<Reply | Failed> => {
    if (job.kind === "load") return load(job.read);
    if (!loaded) { if (!read) return LOST; const r = await load(read); if (!("route" in r)) return r; } // Worker 重開過，先把路線交回去
    return post(job.ask);
  };
  const pump = async () => {
    if (busy) return; busy = true;
    for (let k; (k = ORDER.find((x) => queue.has(x)));) { const job = queue.get(k)!; queue.delete(k); const r = await run(job); job.done(latest.get(k) === job ? r : "stale"); }
    busy = false;
  };
  const add = (job: Job) => { queue.get(job.kind)?.done("stale"); queue.set(job.kind, job); latest.set(job.kind, job); void pump(); };
  const tidy = (r: Reply | Failed | "stale") => (r === "stale" ? r : "error" in r ? { error: r.error, retry: "retry" in r } : r);
  return {
    /** 換路線時，還沒做的比對都不用做了 */
    load: (from: () => Promise<ArrayBuffer>) => new Promise<Answer<Extract<Reply, { route: unknown }>>>((resolve) => {
      for (const k of ["check", "compare"] as const) { queue.get(k)?.done("stale"); queue.delete(k); latest.delete(k); }
      read = from; add({ kind: "load", read: from, done: (r) => resolve(tidy(r) as never) });
    }),
    ask: <T extends Ask["type"]>(ask: Extract<Ask, { type: T }>) => new Promise<Answer<Extract<Reply, T extends "check" ? { groups: unknown } : { table: unknown }>>>((resolve) => add({ kind: ask.type, ask, done: (r) => resolve(tidy(r) as never) } as Job)),
    dispose: () => { for (const j of queue.values()) j.done("stale"); queue.clear(); latest.clear(); stop(LOST); },
  };
}
export type CheckClient = ReturnType<typeof checkClient>;
