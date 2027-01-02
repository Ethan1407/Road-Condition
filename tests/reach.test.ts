// 涵蓋等級看實際抓取結果；電腦代抓的地方公告；部分不能騎的路牌；跨年的日期。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { verdict } from "../scripts/collect/guard.ts";
import { Fetcher } from "../scripts/collect/http.ts";
import { noticeLines, radioDue, statusLines } from "../scripts/collect/live-status.ts";
import { NOTICE_SOURCES } from "../scripts/collect/notices.ts";
import { pushLive } from "../scripts/collect/push-live.ts";
import { makeRelay, readRelay, relayIds } from "../scripts/collect/relay.ts";
import { runNotices, type Source } from "../scripts/collect/run-notices.ts";
import { activeOn, type ActiveClosure } from "../src/lib/closures.ts";
import { emptyText, isCut, lastReached, levelOf, levelText } from "../src/lib/coverage-levels.ts";
import { loadDataset } from "../src/lib/dataset.ts";
import type { DraftFile } from "../src/lib/draft.ts";
import { signs, type SignProps } from "../src/lib/map-marks.ts";
import { readReach } from "../src/lib/reach-read.ts";
import { rideOf, rideOfSegment } from "../src/lib/ride.ts";
import type { Closure } from "../src/lib/schema.ts";
import { datedWindow, ms, windowText } from "../src/lib/time.ts";
import { closure } from "./helpers.ts";

const AT = "2027-01-01T19:13:16+08:00", NOW = ms(AT), days = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const src = (id: string, ok: boolean, o: Partial<Source> = {}): Source => ({ id, name: NOTICE_SOURCES.find((s) => s.id === id)?.name ?? id, enabled: true, ok, count: ok ? 9 : 0, ...o });
const reach = (...s: Source[]) => readReach({ at: AT, sources: s }, AT)!;

describe("涵蓋等級看實際抓取結果", () => {
  // 2027-01-01 的真實紀錄：這些來源從 GitHub 一次都沒有成功過
  const never = ["tccon", "tcpolice", "hlpolice", "khtraffic", "taitung", "hctraffic", "hsinchu", "pingtung", "miaoli", "phpolice"], real = reach(...NOTICE_SOURCES.filter((s) => !s.local).map((s) => src(s.id, !never.includes(s.id))));
  it("從來沒抓到的縣市是「基本」，並寫明抓不到", () => { for (const c of ["hualien", "kaohsiung", "taitung", "hsinchu_city", "hsinchu", "pingtung", "miaoli", "penghu"] as const) { expect(levelOf(c, real), c).toBe("basic"); expect(levelText(c, real)).toContain("地方公告目前抓不到"); expect(emptyText(c, real)).toContain("地方公告目前抓不到"); expect(lastReached(c, real)).toBeNull(); } });
  it("抓得到的不變；臺中還有交通局；本來就沒有來源的不寫抓不到", () => { expect(["taipei", "new_taipei", "tainan"].map((c) => levelOf(c as "taipei", real))).toEqual(["full", "full", "full"]); expect(levelOf("taichung", real)).toBe("partial"); expect(isCut("yunlin", real)).toBe(false); expect(levelText("yunlin", real)).not.toContain("抓不到"); });
  it("7 天內成功過才算；這次失敗但前幾天成功過的仍算", () => { expect(levelOf("kaohsiung", reach(src("khtraffic", false, { okAt: days(6.9) })))).toBe("partial"); expect(levelOf("kaohsiung", reach(src("khtraffic", false, { okAt: days(7.1) })))).toBe("basic"); });
  it("電腦送來的成功紀錄也算", () => { const r = reach(src("khtraffic", false, { relayAt: days(1) })); expect(levelOf("kaohsiung", r)).toBe("partial"); expect(lastReached("kaohsiung", r)).toBe(days(1)); });
  it("格式不對回傳 null；未來的時間不算", () => { expect(readReach({ sources: [] })).toBeNull(); expect(readReach(null)).toBeNull(); expect(levelOf("kaohsiung", reach(src("khtraffic", false, { okAt: days(-2) })))).toBe("basic"); });
});

const draft = (id: string, city: string, url: string, o: Partial<Closure> = {}): DraftFile => ({ excerpt: "道路管制", issues: [], closure: { ...closure({ id, title: "測試管制", city: [city] as never, sources: [{ name: "x", url, publishedAt: "2026-12-30", fetchedAt: AT }], ...o }), segments: [{ name: "測試路", geometry: null, extent: "approximate", level: "ground", direction: "unknown" }] } }) as unknown as DraftFile;
/** 草稿沒有審核欄位 */
const bare = (d: DraftFile) => { const c = d.closure as { verification?: unknown; verifiedAt?: unknown }; delete c.verification; delete c.verifiedAt; };
describe("電腦代抓的地方公告", () => {
  const github = [src("khtraffic", false, { error: "連線失敗：fetch failed" }), src("hctraffic", false, { error: "網站拒絕（403）" }), src("heo", true), src("hlpolice", false, { error: "連線失敗" })], K = "https://www.tbkc.gov.tw/Message/Bulletin/News?id=5b7d1e38-1", good = draft("2026-12-28-khtraffic-5b7d1e38", "kaohsiung", K);
  bare(good);
  const relay = (drafts: DraftFile[], leads = [{ title: "高雄交通管制", url: K, date: "2026-12-28", from: "高雄市交通局" }], sources = [src("khtraffic", true, { okAt: AT })]) => makeRelay(AT, sources, leads, drafts);
  it("只代抓 GitHub 連不上的；拒絕的和已經抓到的不抓", () => { expect(relayIds(github)).toEqual(["khtraffic", "hlpolice"]); expect(relayIds([src("hctraffic", false, { error: "連線失敗" })])).toEqual([]); });
  it("送來的成功紀錄、線索和草稿讀得進來", () => { const r = readRelay(JSON.parse(JSON.stringify(relay([good]).file)), github, NOW); expect(r.sources[0]).toMatchObject({ ok: false, relayAt: AT }); expect(r.sources[3]!.relayAt).toBeUndefined(); expect(r.drafts).toHaveLength(1); expect(r.leads).toHaveLength(1); });
  it("含電話或信箱的不送", () => { const bad = { ...good, excerpt: "請洽 07-229-9825 王小明" }, r = relay([good, bad], [{ title: "洽詢 test@example.com", url: K, date: "2026-12-28", from: "高雄市交通局" }]); expect(r.dropped).toBe(2); expect(r.file.drafts).toHaveLength(1); expect(r.file.leads).toEqual([]); });
  it("縣市、編號、網址和來源不符的草稿不收；GitHub 已經抓得到的來源不收", () => {
    const wrong = [draft("2026-12-28-khtraffic-1", "taipei", K), draft("2026-12-28-khtraffic-2", "kaohsiung", "https://evil.example/1"), draft("2026-12-28-heo-3", "taipei", "https://heo.gov.taipei/x")]; wrong.forEach(bare);
    expect(readRelay(relay(wrong).file, github, NOW).drafts).toEqual([]); expect(readRelay(relay([good]).file, [src("khtraffic", true)], NOW).drafts).toEqual([]);
  });
  it("太久以前或格式不對的不算", () => { expect(readRelay(relay([good], [], [src("khtraffic", true, { okAt: days(8) })]).file, github, NOW)).toMatchObject({ drafts: [], sources: github }); expect(() => readRelay({ v: 2 }, github, NOW)).toThrow(); });
  it("抓取共用流程：記成功時間；失敗時留著上次的；線索不漏", async () => {
    const list = `<ul>${[1, 2].map((i) => `<li><a href="/Message/Bulletin/News?id=${i}b7d1e38-8f39-4fc8-b9a8-4a67a5b810b7">第${i}則道路施工改道措施請用路人注意</a> 2026-12-2${i}</li>`).join("")}</ul>`, s = NOTICE_SOURCES.filter((x) => x.id === "khtraffic").map((x) => ({ ...x, draft: true })), ask = { sources: s, mine: [], events: [], closures: [], today: "2027-01-01", at: AT, keep: () => undefined, leadsToo: true };
    const a = await runNotices({ ...ask, http: { text: async () => list }, before: undefined }); expect(a.sources[0]).toMatchObject({ ok: true, okAt: AT }); expect(a.leads).toHaveLength(2);
    const b = await runNotices({ ...ask, http: { text: async () => { throw new Error("逾時"); } }, before: a.sources }); expect(b.sources[0]).toMatchObject({ ok: false, okAt: AT, fails: 1 });
  });
  it("拒絕讀取的來源直接停用：一個請求都不發，也不算成功", async () => {
    const no = NOTICE_SOURCES.filter((s) => s.refuses); expect(no.map((s) => s.id)).toContain("hctraffic"); let asked = 0;
    const r = await runNotices({ sources: [...no, { ...NOTICE_SOURCES[0]!, enabled: false }], http: { text: async () => { asked++; return ""; } }, mine: [], events: [], closures: [], before: no.map((s) => src(s.id, false, { fails: 6, error: "網站拒絕（403）" })), today: "2027-01-02", at: AT, keep: () => undefined });
    expect(asked).toBe(0); for (const s of r.sources) { expect(s).toMatchObject({ enabled: false, ok: false, count: 0 }); expect(s.okAt).toBeUndefined(); expect(s.fails).toBeUndefined(); }
    const now = reach(...r.sources, src("heo", true)); expect(levelOf("hsinchu_city", now)).toBe("basic"); expect(lastReached("hsinchu_city", now)).toBeNull(); expect(levelText("hsinchu_city", now)).toContain("地方公告目前抓不到");
    expect(levelOf("hsinchu_city", reach(src("hctraffic", true, { enabled: false, okAt: AT })))).toBe("basic"); expect(relayIds(r.sources)).toEqual([]);
    // 停用的不讓整次失敗，其他來源連續失敗 3 次仍然要通知
    expect(verdict([...r.sources, src("heo", true)]).broken).toBe(false); expect(verdict([...r.sources, src("heo", true), src("kinmen", false, { fails: 3 })]).broken).toBe(true); expect(verdict(r.sources).broken).toBe(true);
  });
  it("抓到 0 筆時，寫出網頁標題和長度，才看得出是改版還是暫時的", async () => {
    const r = await runNotices({ sources: NOTICE_SOURCES.filter((s) => s.id === "kinmen"), http: { text: async () => "<title> 系統維護中 </title><p>請稍候</p>" }, mine: [], events: [], closures: [], before: undefined, today: "2027-01-02", at: AT, keep: () => undefined });
    expect(r.sources[0]).toMatchObject({ ok: false, fails: 1 }); expect(r.sources[0]!.error).toMatch(/抓到 0 筆.*系統維護中.*\d+ 字/);
  });
  it("抓取工具遇到 403 就停，不重試", async () => { let n = 0; const f = new Fetcher({ cache: null, gap: 0, get: async (u) => { n++; return { status: u.endsWith("robots.txt") ? 404 : 403, type: "text/html", body: Buffer.from("") }; } }); await expect(f.text("https://a.example/x")).rejects.toThrow("網站拒絕"); expect(n).toBe(2); });
});
describe("送到 live-data 分支", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "push-live-")), store = path.join(dir, "r.git"), work = path.join(dir, "w"), git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8" });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  it("兩種檔案互不覆蓋，分支永遠只有一個 commit，不碰其他分支和工作資料夾", () => {
    git(dir, "init", "-q", "--bare", store); fs.mkdirSync(work); git(work, "init", "-q"); git(work, "remote", "add", "origin", store);
    pushLive(work, () => ({ "radio.json": "r1\n" }), "a"); pushLive(work, (had) => { expect(had).toEqual({ "radio.json": "r1\n" }); return { "notices.json": "n1\n" }; }, "b"); pushLive(work, () => ({ "radio.json": "r2\n" }), "c");
    expect(git(store, "show", "live-data:radio.json")).toBe("r2\n"); expect(git(store, "show", "live-data:notices.json")).toBe("n1\n"); expect(git(store, "show", "live-data:vercel.json")).toContain("deploymentEnabled"); expect(git(store, "rev-list", "--count", "live-data").trim()).toBe("1"); expect(git(store, "branch").trim()).toBe("live-data"); expect(fs.readdirSync(work)).toEqual([".git"]);
  }, 60_000);
});
describe("每天一次的排程", () => {
  const t = (s: string) => ms(`${s}+08:00`);
  it("警廣每週一送一次，沒成功就隔天再試", () => { const last = "2027-01-04T22:01:00+08:00"; expect(radioDue("2026-12-31T23:51:27+08:00", t("2027-01-03T22:00:00"))).toBe(false); expect(radioDue("2026-12-31T23:51:27+08:00", t("2027-01-04T22:00:05"))).toBe(true); expect(radioDue("2026-12-31T23:51:27+08:00", t("2027-01-05T22:00:05"))).toBe(true); expect(radioDue(last, t("2027-01-05T22:00:05"))).toBe(false); expect(radioDue(last, t("2027-01-11T22:00:05"))).toBe(true); expect(radioDue(undefined, NOW)).toBe(true); });
  it("狀態分開寫兩項", () => { expect(statusLines(null, true, NOW).join()).toContain("警廣通報"); const s = { pushedAt: AT, last: AT, message: "" }; expect(noticeLines(s, true, NOW).join()).toContain("目前正常"); expect(noticeLines(null, true, NOW).join("\n")).toContain("再執行一次 npm run live:install"); });
});

const line = (x: number, len: number, y = 25) => ({ type: "LineString" as const, coordinates: [[x, y], [x + len, y]] as [number, number][] });
const seg = (name: string, geometry: ReturnType<typeof line>, bicycleAccess: "closed" | "open" | "walk" | "unknown") => ({ name, geometry, extent: "exact" as const, level: "ground" as const, direction: "both" as const, bicycleAccess });
const props = (items: ActiveClosure[]) => signs(items, [], (_i, s) => s.segment.name).map((f) => ({ ...(f.properties as SignProps), at: (f.geometry as unknown as { coordinates: [number, number] }).coordinates }));
describe("部分不能騎的路牌放在不能騎的路段", () => {
  const day = "2027-01-10", on = (...segments: ReturnType<typeof seg>[]) => activeOn([closure({ id: "x", windows: [{ start: `${day}T06:00:00+08:00`, end: `${day}T09:00:00+08:00` }], segments })], day, null);
  it("長的可以騎、短的不能騎：路牌和路名都用短的那段，相連或分開都一樣", () => { for (const gap of [0, 0.02]) { const p = props(on(seg("長路", line(121.5, 0.02), "open"), seg("短路", line(121.52 + gap, 0.002), "closed"))); expect(p.length).toBeGreaterThan(0); for (const s of p) { expect(s.at[0], String(gap)).toBeGreaterThan(121.5199); if (s.z >= 13) expect(s.tag).toBe("短路"); } } });
  it("同樣嚴重的選最長的；不能騎比只能牽行優先", () => { const p = props(on(seg("短", line(121.5, 0.002), "closed"), seg("長", line(121.502, 0.006), "closed"), seg("牽", line(121.508, 0.02), "walk"), seg("可", line(121.53, 0.03), "open"))).filter((s) => s.z === 13); expect(p[0]!.tag).toBe("長"); });
  it("選中的路段是一個點、畫不出來時，退回最長的", () => { const p = props(on(seg("長路", line(121.5, 0.02), "open"), seg("壞", line(121.52, 0), "closed"))); expect(p.length).toBeGreaterThan(0); expect(p.find((s) => s.z === 14)!.tag).toBe("長路"); });
  it("現有的每一筆「部分路段不能騎」，路牌都在不能騎或只能牽行的路段上", () => {
    const all = loadDataset("data", { drafts: false }).closures; let n = 0;
    for (const c of all) for (const w of [...new Set([...c.windows, ...c.segments.flatMap((s) => s.windows ?? [])].map((w) => w.start.slice(0, 10)))]) for (const item of activeOn([c], w, null)) { if (rideOf(item) !== "caution") continue; n++; const bad = item.segments.filter((s) => ["closed", "caution"].includes(rideOfSegment(s))).map((s) => s.segment.name); for (const s of props([item])) if (s.z >= 13) expect(bad, `${c.id} ${w}`).toContain(s.tag); }
    expect(n).toBeGreaterThan(5);
  });
});
describe("跨年和整天封閉的時間", () => {
  const w = { start: "2026-11-30T00:00:00+08:00", end: "2027-07-28T00:00:00+08:00" };
  it("今天整天都封的只寫到哪一天；跨年要寫年份", () => { expect(windowText(w, "2027-01-01")).toBe("整天封閉，到 2027/7/27"); expect(windowText({ start: "2027-01-01T00:00:00+08:00", end: "2027-03-01T17:00:00+08:00" }, "2027-02-01")).toBe("整天封閉，到 3/1 17:00"); });
  it("開始和結束不同年一定寫年份，不管多長", () => { expect(datedWindow(w)).toBe("2026/11/30 00:00 到 2027/7/27 24:00"); expect(datedWindow({ start: "2026-12-31T22:00:00+08:00", end: "2027-01-01T03:00:00+08:00" })).toBe("2026/12/31 22:00 到 2027/1/1 03:00"); expect(datedWindow({ start: "2027-01-01T22:00:00+08:00", end: "2027-01-02T03:00:00+08:00" })).toBe("1/1 22:00 到隔天 03:00"); });
});
