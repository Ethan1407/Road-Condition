import { describe, expect, it } from "vitest";
import { checkBranch } from "../scripts/collect/publish.ts";
import { tdxLive } from "../scripts/collect/tdx-live.ts";
import { mayCall, TDX_SOURCES, tdxToday } from "../scripts/collect/tdx.ts";
import { FEED, freshLive, isAging, RADIO, type Live } from "../src/lib/live-types.ts";
import { feedSchema, radioFeed, radioSource, readFeedFile, RADIO_FILE, TDX_FILE } from "../src/lib/radio-feed.ts";
import { addDays, ms, toIso } from "../src/lib/time.ts";

const NOW = ms("2026-12-28T10:48:00+08:00"), MIN = 60_000;
const r = (comment: string, o: Record<string, string> = {}) => ({ UID: "11512280001-0", srcdetail: "公路局北區養護工程分局", roadtype: "交通障礙", areaNm: "(北橫公路)-台７線", road: "", comment, happendate: "2026-12-28", happentime: "09:15:00.0000000", modDttm: "2026-12-28 10:19:34.143", x1: "121.40469", y1: "24.67498", direction: "雙向", ...o });
const raw = (...x: object[]) => ({ result: x }), slide = r("雙向在49.8公里.邊坡坍方.道路不通.洽信義交通分隊02-2345-6789");
const file = (fetched: number, data = NOW - 20 * MIN) => JSON.stringify({ ...radioFeed(raw(slide), NOW), fetchedAt: toIso(fetched), dataAt: toIso(data) });
/** 依網址決定成功或失敗，記下讀取順序 */
const from = (map: Record<string, string>) => { const seen: string[] = []; return { seen, get: async (u: string) => { seen.push(u); if (!(u in map)) throw new Error("連不上"); return map[u]!; } }; };

describe("警廣轉送檔", () => {
  it("只留公里數和種類，不含原文、電話、單位以外的字", () => {
    const f = radioFeed(raw(slide), NOW); expect(f).toMatchObject({ v: 1, fetchedAt: "2026-12-28T10:48:00+08:00", dataAt: "2026-12-28T10:19:34+08:00", items: [{ id: "pbs-11512280001", title: "台7線 坍方或土石", reason: "49.8 公里處，坍方或土石，道路不通", county: "taoyuan" }] });
    expect(JSON.stringify(f)).not.toMatch(/2345|信義|邊坡/);
  });
  it("含電話、信箱、標籤或多出欄位的檔案一律拒絕", () => {
    const f = radioFeed(raw(slide), NOW), bad = (o: object) => feedSchema.safeParse({ ...f, items: [{ ...f.items[0]!, ...o }] }).success;
    expect(bad({})).toBe(true); for (const reason of ["洽 02-2345-6789", "0912345678", "a@b.com", "<img src=x>"]) expect(bad({ reason }), reason).toBe(false);
    expect(bad({ note: "x" })).toBe(false); expect(bad({ county: "nowhere" })).toBe(false); expect(bad({ id: "live-1" })).toBe(false);
  });
  it("來源太舊時不送出", () => { expect(() => radioFeed(raw(r("在49公里.坍方", { modDttm: "2026-12-28 03:00:00.0" })), NOW)).toThrow("過舊"); });
  it("強制更新只准用在 live-data", () => { expect(checkBranch("HEAD:refs/heads/live-data")).toBeTruthy(); for (const b of ["HEAD:refs/heads/main", "HEAD:main", "main", "HEAD:refs/heads/live-data2", "--all"]) expect(() => checkBranch(b), b).toThrow("不能強制更新"); });
});
describe("警廣的讀取順序", () => {
  it("直連成功就不讀別的", async () => { const s = from({ [RADIO.feed]: JSON.stringify(raw(slide)), [RADIO_FILE]: file(NOW) }), l = await radioSource(s.get, () => NOW)(); expect(l).toMatchObject({ state: "ok" }); expect(l).not.toHaveProperty("via"); expect(s.seen).toEqual([RADIO.feed]); });
  it("直連失敗改讀轉送檔，再失敗才用 TDX", async () => {
    expect(await radioSource(from({ [RADIO_FILE]: file(NOW - 10 * MIN) }).get, () => NOW)()).toMatchObject({ state: "ok", via: "relay", fetchedAt: "2026-12-28T10:38:00+08:00", items: [{ title: "台7線 坍方或土石" }] });
    expect(await radioSource(from({ [RADIO_FILE]: file(NOW - 200 * MIN), [TDX_FILE]: file(NOW - 5 * MIN) }).get, () => NOW)()).toMatchObject({ state: "ok", via: "tdx" });
  });
  it("轉送檔壞掉、超過 3 小時、來源太久沒有新通報，都是無法取得", async () => { for (const f of ["{", "{}", file(NOW - 181 * MIN), file(NOW, NOW - RADIO.staleMs - MIN), file(NOW + 60 * MIN)]) expect(await radioSource(from({ [RADIO_FILE]: f }).get, () => NOW)()).toEqual({ state: "unavailable" }); });
  it("45 分鐘內正常，之後標過時，3 小時後不顯示", () => {
    const l: Live = readFeedFile(file(NOW), NOW, "relay"); expect(isAging(l, NOW + 44 * MIN)).toBe(false); expect(isAging(l, NOW + 46 * MIN)).toBe(true); expect(freshLive(l, NOW + 179 * MIN, RADIO.staleMs).state).toBe("ok"); expect(freshLive(l, NOW + FEED.deadMs + 1, RADIO.staleMs).state).toBe("unavailable");
    expect(isAging({ state: "ok", dataAt: toIso(NOW), items: [] }, NOW + 90 * MIN)).toBe(false);
  });
});
describe("TDX 即時備援", () => {
  // 欄位依官方規格（道路事件 v1 LiveEvent），還沒有用真實資料驗證
  const e = (o: object = {}) => ({ EventID: "H-1", EventTitle: "台8線坍方", Description: "洽 0912-345-678", EventType: 6, EventSubType: 604, EffectiveTime: "2026-12-28T08:00:00+08:00", Positions: "POINT(121.49 24.18)", Location: { FreeExpressHighway: { Road: "台8線", StartKM: "150K+000", EndKM: "151K+000" } }, Impact: { Severity: 2, Regulations: [1] }, ...o }), live = (...Items: object[]) => tdxLive({ UpdateTime: "2026-12-28T10:40:00+08:00", Items }, NOW).items;
  it("坍方和封閉轉成同一種格式", () => { expect(live(e())).toMatchObject([{ id: "tdx-H-1", title: "台8線 坍方", reason: "150K+000 至 151K+000，坍方，道路不通", kind: "道路不通", county: "hualien", end: null }]); expect(JSON.stringify(live(e()))).not.toContain("0912"); });
  it("事故、施工、快速公路、已結束、沒封閉的淹水不收", () => { for (const o of [{ EventSubType: 102 }, { EventSubType: 207 }, { Location: { FreeExpressHighway: { Road: "台64線" } } }, { ExpireTime: "2026-12-28T09:00:00+08:00" }, { EventSubType: 605, Impact: { Severity: 1 } }, { Location: null }]) expect(live(e(o)), JSON.stringify(o)).toEqual([]); });
  it("每個來源隔天輪流，一個月連同備援不超過 800 次", () => {
    expect(new Set([...tdxToday("2027-01-01"), ...tdxToday("2027-01-02")]).size).toBe(TDX_SOURCES.length); let calls = 31 * 12; for (let i = 0; i < 31; i++) calls += tdxToday(addDays("2027-01-01", i)).length;
    expect(mayCall({ month: "2027-01", calls }, 0)).toBe(true); expect(calls + 31 * 13).toBeLessThan(1000);
  });
});
