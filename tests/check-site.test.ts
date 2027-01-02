import { expect, it } from "vitest";
import { problems, type Got } from "../src/lib/site-check.ts";

const now = Date.parse("2027-01-02T12:00:00+08:00"), ok = (body: string): Got => ({ status: 200, body });
const good = { home: ok("<title>避封港｜全台封路地圖</title><p>今天和未來 7 天</p>"), live: ok(JSON.stringify({ roads: { state: "ok" }, radio: { state: "unavailable" } })), index: ok(JSON.stringify({ soonFrom: "2027-01", eventMonths: ["2027-01"], regions: { north: { months: ["2027-01"], open: true } } })), soon: ok(JSON.stringify([{ id: "a" }])), status: ok(JSON.stringify({ at: "2027-01-02T05:20:00+08:00" })) };
it("都正常就沒有問題；警廣讀不到是常態，不算", () => expect(problems(good, now)).toEqual([]));
it("任何一項壞掉都寫出是哪一項", () => {
  expect(problems({ ...good, home: { status: 503, body: "" } }, now)).toEqual(["首頁：HTTP 503"]);
  expect(problems({ ...good, home: { status: 0, body: "", error: "timeout" } }, now)).toEqual(["首頁：連不上（timeout）"]);
  expect(problems({ ...good, home: ok("<title>This deployment is paused</title>") }, now)[0]).toMatch(/^首頁：/);
  expect(problems({ ...good, live: ok("<html>") }, now)).toEqual(["即時狀況：內容不是預期的格式"]);
  expect(problems({ ...good, index: ok(JSON.stringify({ regions: {} })) }, now)).toEqual(["資料清單：沒有任何封路或活動"]);
  expect(problems({ ...good, soon: ok("[]") }, now)).toEqual(["封路資料：一筆都沒有"]);
});
it("最後檢查公告超過 48 小時、沒有時間，或時間在未來都算問題", () => {
  for (const [at, want] of [["2026-12-31T11:00:00+08:00", /超過 48 小時/], [null, /沒有時間/], ["2027-01-05T00:00:00+08:00", /在未來/]] as const) expect(problems({ ...good, status: ok(JSON.stringify({ at })) }, now)[0]).toMatch(want);
  expect(problems({ ...good, status: ok(JSON.stringify({ at: "2026-12-31T12:30:00+08:00" })) }, now)).toEqual([]);
});
it("省道即時來源讀不到只提醒，不當成網站壞掉", () => expect(problems({ ...good, live: ok(JSON.stringify({ roads: { state: "unavailable" }, radio: { state: "unavailable" } })) }, now)).toEqual([]));
