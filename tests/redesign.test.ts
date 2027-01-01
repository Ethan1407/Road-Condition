// 重複檢查、來源分組、公告狀態、合併後的舊編號、警廣排程狀態。
import { describe, expect, it } from "vitest";
import { statusLines } from "../scripts/collect/live-status.ts";
import { isLead, NOTICE_SOURCES, noticeDraft } from "../scripts/collect/notices.ts";
import { diffs, updateDraft } from "../scripts/collect/official.ts";
import { statusDetail, statusText, unfinished, unknownNote, verdict } from "../src/lib/closures.ts";
import { loadDataset } from "../src/lib/dataset.ts";
import { toClosure, toDraft } from "../src/lib/draft.ts";
import { findDuplicates, similarName } from "../src/lib/duplicates.ts";
import type { Closure } from "../src/lib/schema.ts";
import { splitSources } from "../src/lib/source-types.ts";
import { closure } from "./helpers.ts";

const line = (x: number) => [{ name: "路", geometry: { type: "LineString" as const, coordinates: [[x, 25], [x + 0.01, 25]] as [number, number][] }, extent: "exact" as const, level: "ground" as const, direction: "both" as const }];
const a = closure({ id: "a", title: "臺北市元旦升旗路跑", segments: line(121.5) }), b = closure({ id: "b", title: "116年臺北市元旦升旗路跑", segments: line(121.5001) });
const real = loadDataset("data", { drafts: false }).closures, now = Date.parse("2027-01-01T13:00:00+08:00");

describe("重複檢查", () => {
  it("同一場活動有兩筆要提醒，地點和名稱不同也算", () => { expect(findDuplicates([{ ...a, eventId: "e" }, { ...b, eventId: "e", title: "別的名字", segments: line(120) }])).toMatchObject([{ a: { id: "a" }, b: { id: "b" }, reason: "同一場活動" }]); });
  it("縣市、時間、路線、名稱都像才提醒", () => {
    expect(findDuplicates([a, b])).toHaveLength(1);
    const day = [{ start: "2027-03-01T00:00:00+08:00", end: "2027-03-02T00:00:00+08:00" }];
    for (const o of [{ city: ["taoyuan"] }, { windows: day }, { segments: line(121.6) }, { title: "成蘆橋分隔島拆除" }] as Partial<Closure>[]) expect(findDuplicates([a, { ...b, ...o }]), JSON.stringify(o)).toEqual([]);
  });
  it("每天管制的和單日時段也比得出來", () => { expect(findDuplicates([a, { ...b, windows: [], daily: { from: "2026-12-01", until: null, closed: [{ start: "08:00", end: "09:00" }] } }])).toHaveLength(1); });
  it("標過不是重複、已取消、已被取代的不提醒", () => { expect(findDuplicates([{ ...a, notDuplicates: ["b"] }, b])).toEqual([]); expect(findDuplicates([a, { ...b, notDuplicates: ["a"] }])).toEqual([]); expect(findDuplicates([a, { ...b, status: "cancelled" }])).toEqual([]); expect(findDuplicates([{ ...a, supersedes: ["b"] }, b])).toEqual([]); });
  it("名稱只有年份、標點不同算相似", () => { expect(similarName(a.title, b.title)).toBe(true); expect(similarName("成蘆橋", "中興路")).toBe(false); });
  it("現有的封路都處理過", () => { expect(findDuplicates(real)).toEqual([]); });
});
describe("合併元旦升旗路跑", () => {
  const c = real.find((x) => x.id === "2026-12-28-manual-4")!;
  it("只剩一筆，舊編號留成別名", () => { expect(real.filter((x) => x.eventId === c.eventId)).toHaveLength(1); expect(c.aliases).toEqual(["2027-01-01-taipei-flag-run"]); });
  it("路段不重複，市民廣場前仁愛路還在，來源都保留", () => { expect(c.segments).toHaveLength(4); expect(c.segments.some((s) => s.name.includes("市民廣場前仁愛路"))).toBe(true); expect(c.sources.length).toBeGreaterThanOrEqual(4); expect(c.notes).toMatch(/公共運輸處公布 07:30.*警察局公布 07:50/); });
  it("移回草稿再核准，別名和互相連結不會掉", () => { const r = toClosure(toDraft({ ...c, related: [{ id: "x", text: "對照" }], notDuplicates: ["y"] }), c.verifiedAt); expect(r.data).toMatchObject({ aliases: c.aliases, related: [{ id: "x" }], notDuplicates: ["y"] }); });
  it("南橫兩筆互相連結，標題先寫差別", () => { const [x, y] = ["bicycle", "vehicles"].map((k) => real.find((r) => r.id === `2026-12-31-route-20-${k}`)!) as [Closure, Closure]; expect(x.related![0]!.id).toBe(y.id); expect(y.related![0]!.id).toBe(x.id); expect(x.title).toContain("自行車"); expect(y.title).toContain("汽機車"); });
  it("互相連結的編號都存在", () => { for (const r of real) for (const x of r.related ?? []) expect(real.some((k) => k.id === x.id), x.id).toBe(true); });
});
describe("公告狀態和來源", () => {
  const act = (c: Closure) => ({ closure: c, segments: c.segments.map((s) => ({ bicycleAccess: s.bicycleAccess ?? c.bicycleAccess })) }) as unknown as Parameters<typeof verdict>[0];
  it("收合只寫四種狀態", () => { expect([closure(), closure({ status: "estimated", basis: "organizer" }), closure({ status: "estimated", basis: "route" }), closure({ verification: "unverified" })].map(statusText)).toEqual(["已公告", "主辦單位公布", "依路線推測", "未確認"]); });
  it("未審核的推測封路不能說政府已公告", () => { const t = statusDetail(closure({ status: "estimated", basis: "route", verification: "unverified" })); expect(t).toContain("未確認"); expect(t).not.toContain("政府已公告"); });
  it("推測的寫還沒公告，已公告的寫公告沒寫", () => { expect(verdict(act(closure({ status: "estimated", basis: "route" }))).text).toBe("還沒公告"); expect(unknownNote(closure({ status: "estimated", basis: "route" }))).toBe("目前只有賽事路線，正式管制公布後會更新。"); expect(verdict(act(closure())).text).toBe("公告沒寫"); });
  it("法條和辦公日曆放進判斷依據；只有依據時直接列出", () => { const s = ["臺北市交通局", "道路交通管理處罰條例第 69 條", "人事總處辦公日曆表"].map((name) => ({ name })); expect(splitSources(s)).toEqual({ notices: [s[0]], basis: [s[1], s[2]] }); expect(splitSources(s.slice(1))).toEqual({ notices: s.slice(1), basis: [] }); });
  it("還沒結束的封路包含還沒開始和沒有結束日的", () => { const w = (x: string, y: string) => closure({ windows: [{ start: `2027-01-${x}T00:00:00+08:00`, end: `2027-01-${y}T00:00:00+08:00` }] }); expect(unfinished([w("01", "02"), w("05", "06"), closure({ windows: [], daily: { from: "2026-01-01", until: null, closed: [{ start: "08:00", end: "09:00" }] } })], now)).toHaveLength(3); expect(unfinished([closure()], now)).toEqual([]); });
});
describe("收集程式", () => {
  const S = NOTICE_SOURCES.find((s) => s.id === "tntraffic")!, n = (title: string, date = "2026-12-20") => ({ title, date, url: "https://traffic.tainan.gov.tw/Announcement/trafficcontrol?pageIndex=1&PageType=1&id=b188382a-ae1d-46b8-9648-725139c92662" });
  it("最近 60 天漏掉的標題寫法現在收得到，真的完工的還是不收", () => { expect(["大里美群橋用路人注意! 12/29夜間封橋施工 12/31起改走鋼便橋", "中清路用路人注意!文心路至大連路段12/17起夜間燙平施工", "路口改善工程完工倒數!12/23夜間刨鋪施工 提醒用路人提前改道"].map((t) => isLead(n(t)))).toEqual([true, true, true]); expect(isLead(n("金龍路完工 恢復通行 管制"))).toBe(false); });
  it("臺南的公告直接做成草稿", () => { const d = noticeDraft(n("公告臺南市安平區安港路道路交通管制"), "公告事項: 一、交通管制: (一)管制時段:115年12月31日17時至116年1月1日凌晨3時。 (二)管制路段:安港路。", S, "2026-12-20", "2026-12-20T05:00:00+08:00"); expect(d).toMatchObject({ closure: { id: "2026-12-20-tntraffic-b188382a", city: ["tainan"], windows: [{ start: "2026-12-31T17:00:00+08:00", end: "2027-01-01T03:00:00+08:00" }] } }); });
  it("推測的賽事等到政府公告，會提出取代它的更新草稿", () => {
    const c = closure({ id: "2027-01-10-run", eventId: "ev", title: "渣打馬拉松", status: "estimated", basis: "route", windows: [{ start: "2027-01-10T05:00:00+08:00", end: "2027-01-10T12:00:00+08:00" }] }), e = { id: "ev", name: "2027渣打臺北公益馬拉松", startDate: "2027-01-10", venue: { city: "臺北市" } }, k = { title: "「2027渣打臺北公益馬拉松」交通管制措施", date: "2027-01-04", url: "https://td.police.gov.taipei/News_Content.aspx?n=1&s=ABC123" }, body = "「2027渣打臺北公益馬拉松」訂於116年1月10日5時至13時,管制仁愛路全線。";
    expect(updateDraft(k, body, NOTICE_SOURCES.find((s) => s.id === "td")!, e, diffs(k, body, e, c), "2027-01-05", "2027-01-05T05:00:00+08:00", { approvedEvent: true, closure: c })!.closure).toMatchObject({ status: "confirmed", basis: "government", supersedes: [c.id] });
  });
});
describe("警廣排程狀態", () => {
  const ok = { pushedAt: "2027-01-01T12:40:00+08:00", last: "2027-01-01T12:40:00+08:00", message: "" };
  it("沒安裝時告訴使用者下一步", () => { const t = statusLines(null, false, now).join("\n"); expect(t).toContain("還沒安裝"); expect(t).toContain("還沒有成功過"); expect(t).toContain("npm run live:install"); });
  it("每週送一次：送出幾天後排程仍算正常，但要說網站看不到；超過一週沒送才提醒", () => { const at = (d: number) => statusLines({ ...ok, pushedAt: new Date(now - d * 86_400_000).toISOString() }, true, now).join("\n"); expect(at(4)).toContain("排程正常"); expect(at(4)).toContain("現在看不到"); expect(at(9)).not.toContain("排程正常"); });
  it("正常時寫出多久以前；成功後仍看得到上次錯誤", () => { const t = statusLines({ ...ok, failedAt: "2027-01-01T10:00:00+08:00", error: "連線失敗" }, true, now).join("\n"); expect(t).toContain("20 分鐘前"); expect(t).toContain("3 小時前"); expect(t).toContain("連線失敗"); expect(t).toContain("目前正常"); });
});
