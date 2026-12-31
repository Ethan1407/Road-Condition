import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkClient, TIMEOUT_MS } from "../src/lib/check-client.ts";
import type { Reply, Request } from "../src/workers/check.worker.ts";

/** 假的 Worker：reply 決定每則訊息怎麼回；回傳 null 代表沒有回應 */
type Fake = { sent: Request[]; onmessage: ((e: MessageEvent<Reply>) => void) | null; onerror: ((e: ErrorEvent) => void) | null; onmessageerror: null; postMessage: (m: Request) => void; terminate: () => void; dead: boolean };
const setup = (reply: (m: Request, worker: number) => object | null | "crash") => {
  const workers: Fake[] = [];
  const client = checkClient(() => {
    const n = workers.length, w: Fake = { sent: [], onmessage: null, onerror: null, onmessageerror: null, dead: false, terminate: () => { w.dead = true; },
      postMessage: (m) => { w.sent.push(m); const r = reply(m, n); setTimeout(() => { if (w.dead || r === null) return; if (r === "crash") w.onerror?.({} as ErrorEvent); else w.onmessage?.({ data: { id: m.id, ...r } } as MessageEvent<Reply>); }, 10); } };
    workers.push(w); return w as never;
  });
  return { client, workers };
};
const ok = (m: Request) => (m.type === "load" ? { route: { name: "r" } } : { groups: [(m as { options: { start: number } }).options.start] });
const bytes = async () => new ArrayBuffer(8), check = (start: number) => ({ type: "check" as const, key: "k", closures: [], options: { start, speedKmh: 20 } });
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const settle = async <T>(p: Promise<T>) => { await vi.advanceTimersByTimeAsync(TIMEOUT_MS * 3); return p; };

describe("和路線檢查 Worker 溝通", () => {
  it("快速連續改條件：只有最後一次有結果，中間的不送出", async () => {
    const { client, workers } = setup(ok); await settle(client.load(bytes));
    const all = await settle(Promise.all([1, 2, 3, 4, 5].map((n) => client.ask(check(n)))));
    expect(all.slice(0, 4)).toEqual(["stale", "stale", "stale", "stale"]); expect(all[4]).toMatchObject({ groups: [5] });
    expect(workers).toHaveLength(1); expect(workers[0]!.sent.filter((m) => m.type === "check").length).toBeLessThanOrEqual(2);
  });
  it("連續換檔案只採用最後一個，舊路線還沒做的比對取消", async () => {
    const { client } = setup(ok), a = client.load(bytes), c = client.ask(check(1)), b = client.load(bytes);
    expect(await settle(a)).toBe("stale"); expect(await settle(c)).toBe("stale"); expect(await settle(b)).toHaveProperty("route");
  });
  it("超過 15 秒沒有回應：說明原因，可以重試；重試會重開 Worker 並交回路線", async () => {
    const { client, workers } = setup((m, n) => (n === 0 && m.type === "check" ? null : ok(m))); await settle(client.load(bytes));
    expect(await settle(client.ask(check(1)))).toEqual({ error: "超過 15 秒沒有完成檢查。", retry: true }); expect(workers[0]!.dead).toBe(true);
    expect(await settle(client.ask(check(1)))).toMatchObject({ groups: [1] }); expect(workers[1]!.sent.map((m) => m.type)).toEqual(["load", "check"]);
  });
  it("Worker 載入失敗或當掉時可以重試", async () => {
    const { client } = setup((m, n) => (n === 0 ? "crash" : ok(m))); expect(await settle(client.load(bytes))).toMatchObject({ retry: true }); expect(await settle(client.load(bytes))).toHaveProperty("route");
    let first = true; const c = checkClient(() => { if (first) { first = false; throw new Error("blocked"); } return setupWorker(); }); expect(await settle(c.load(bytes))).toMatchObject({ retry: true }); expect(await settle(c.load(bytes))).toHaveProperty("route");
  });
  it("檔案本身有問題時不建議重試", async () => { const { client } = setup(() => ({ error: "這不是 GPX" })); expect(await settle(client.load(bytes))).toEqual({ error: "這不是 GPX", retry: false }); });
  it("讀不到檔案時說明", async () => { const { client } = setup(ok); expect(await settle(client.load(() => Promise.reject(new Error("x"))))).toMatchObject({ retry: true }); });
});
function setupWorker() { const w: Record<string, unknown> = { terminate: () => {}, postMessage: (m: Request) => { setTimeout(() => (w.onmessage as (e: unknown) => void)({ data: { id: m.id, ...ok(m) } }), 1); } }; return w as never; }
