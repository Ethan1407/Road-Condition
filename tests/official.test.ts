import { describe, expect, it } from "vitest";
import { bodyOf, lastDate, NOTICE_SOURCES, parseList, parseTyPolice, parseTyTraffic } from "../scripts/collect/notices.ts";
import { datesIn, diffs, findEvent, nameHit, roadsIn, updateDraft, waiting } from "../scripts/collect/official.ts";
import { draftSchema } from "../src/lib/draft.ts";
import { ms } from "../src/lib/time.ts";
import { whyNot } from "../src/lib/unverified.ts";
import { closure } from "./helpers.ts";

const TODAY = "2027-01-05", AT = "2027-01-05T05:17:00+08:00", S = NOTICE_SOURCES.find((s) => s.id === "td")!;
const ev = (name: string, startDate: string, id = "ev") => ({ id, name, startDate, venue: { city: "臺北市" } }), RUN = ev("2027渣打臺北公益馬拉松", "2027-01-10");
const n = (title: string, date = "2027-01-04") => ({ title, date, url: "https://td.police.gov.taipei/News_Content.aspx?n=1&s=ABC123" });
const old = (o = {}) => closure({ id: "2027-01-10-run", eventId: "ev", title: "渣打馬拉松", basis: "organizer", status: "estimated", windows: [{ start: "2027-01-10T05:00:00+08:00", end: "2027-01-10T12:00:00+08:00" }], ...o });
const BODY = "「2027渣打臺北公益馬拉松」訂於116年1月10日(星期日)5時至13時,管制仁愛路、信義路全線。車輛請改道和平東路行駛。";

describe("公告對活動", () => {
  it("名稱要像、日期要近", () => {
    expect(findEvent(n("「2027渣打臺北公益馬拉松」交通管制措施"), [RUN], TODAY)?.id).toBe("ev");
    expect(findEvent(n("「2027渣打臺北公益馬拉松」交通管制措施"), [RUN], "2027-01-11")).toBeUndefined();
    expect(findEvent(n("「2027渣打臺北公益馬拉松」交通管制措施", "2026-01-04"), [RUN], TODAY)).toBeUndefined();
  });
  it("短名稱要全部吻合，不同場不會混", () => { expect(nameHit("「2026渣打臺北公益馬拉松」管制", "臺北馬拉松")).toBe(0); expect(nameHit("「2026臺北馬拉松」管制", "2026渣打臺北公益馬拉松")).toBe(0); expect(nameHit("「2026台北馬拉松」管制", "2026臺北馬拉松")).toBe(1); expect(nameHit("跑進落羽松秘境!大溪馬拉松11月22日登場", "大溪落羽松馬拉松")).toBeGreaterThan(0.6); });
  it("跨年的日期往後推", () => { expect(datesIn("1/10 和 12月31日、116年1月2日", "2026-12-25")).toEqual(["2027-01-10", "2026-12-31", "2027-01-02"]); });
  it("路名不含改道路線和「用路人」這類詞", () => { expect(roadsIn("管制大溪區旭日路二段,請用路人注意。1月10日管制仁愛路一至四段、市府路(松高路至松壽路)路口。改道和平東路。公車改行信義路")).toEqual(["旭日路", "仁愛路", "市府路", "松高路", "松壽路"]); });
});
describe("比對已核准的封路", () => {
  it("標出來源、時間和路段的差異", () => { const d = diffs(n("「2027渣打臺北公益馬拉松」交通管制措施"), BODY, RUN, old()); expect(d).toHaveLength(3); expect(d.join()).toMatch(/已有政府公告.*時間不同：.*13:00.*12:00.*仁愛路、信義路/); expect(d.join()).not.toContain("和平東路"); });
  it("改期", () => { expect(diffs(n("「2027渣打臺北公益馬拉松」改期至1月17日 交通管制"), "", RUN, old())[0]).toContain("日期不同：公告是 1 月 17 日"); });
  it("已核准的資料就是依這則公告，不再提醒", () => { const c = old(); expect(diffs(n("x"), BODY, RUN, { ...c, sources: [{ ...c.sources[0]!, url: n("x").url }] })).toEqual([]); });
  it("更新草稿沿用路線、核准後取代，而且不會自動公開", () => {
    const note = n("「2027渣打臺北公益馬拉松」交通管制措施"), c = old(), d = updateDraft(note, BODY, S, RUN, diffs(note, BODY, RUN, c), TODAY, AT, { approvedEvent: true, closure: c })!;
    expect(draftSchema.safeParse(d).success).toBe(true); expect(d.closure).toMatchObject({ id: "2027-01-04-td-abc123", supersedes: [c.id], eventId: "ev", basis: "government", status: "confirmed", windows: [{ end: "2027-01-10T13:00:00+08:00" }] }); expect(d.closure.segments).toEqual(c.segments);
    expect(whyNot({ ...d, issues: [] }, { now: ms("2027-01-09T10:00:00+08:00"), approved: [], rejected: new Set() })).toEqual(["會取代已核准的封路，要由人決定"]);
  });
  it("還沒有封路資料就做一般草稿；活動沒核准不連結", () => { const note = n("「2027渣打臺北公益馬拉松」交通管制措施"), d = updateDraft(note, BODY, S, RUN, diffs(note, BODY, RUN), TODAY, AT, { approvedEvent: false })!; expect(d.closure).toMatchObject({ category: "race", segments: [{ geometry: null }] }); expect(d.closure.eventId).toBeUndefined(); });
  it("兩週內還沒看到公告的活動", () => { expect(waiting([RUN, ev("遠的", "2027-02-10", "b"), ev("有公告", "2027-01-09", "c")], new Set(["c"]), TODAY).map((e) => e.id)).toEqual(["ev"]); });
});
describe("桃園來源", () => {
  it("交通局列表", () => { expect(parseTyTraffic('<tr class="x"><td>115/12/24</td><td>公告</td><td><a class="l" href="upt.aspx?p0=106308&pageno=1&key=">「就職典禮」交通管制</a></td></tr>', "https://traffic.tycg.gov.tw/businessD/post/list.aspx")).toEqual([{ title: "「就職典禮」交通管制", url: "https://traffic.tycg.gov.tw/businessD/post/upt.aspx?p0=106308", date: "2026-12-24" }]); });
  it("交警大隊列表：民國年換成西元，不帶藏在註解裡的內文", () => { expect(parseTyPolice('<a href="index-15-0-405"  title="市長盃自由車錦標賽活動交通管制公告" ><h3>市長盃<span>&nbsp;/&nbsp;更新日期：115-05-22</span></h3><!--p class="quote">王姓男子</p--></a>', "https://traffic2.tyhp.gov.tw/index-15")).toEqual([{ title: "市長盃自由車錦標賽活動交通管制公告", url: "https://traffic2.tyhp.gov.tw/index-15-0-405", date: "2026-05-22" }]); });
  it("「21~23日及28~30日」要讀到最後一天", () => { expect(lastDate("115年12月21~23日及28~30日夜間封閉", "2026-12-22")).toBe("2026-12-30"); });
  it("警分局列表：取完整標題，不帶摘要", () => { expect(parseTyPolice('<a href="index.php?catid=384&cid=5&id=131276&action=view"  title="石門水庫路跑12月6日登場 大溪警部署交管籲提前改道" ><div>石門水庫...<span>&nbsp;/&nbsp;更新日期：2026-12-04</span></div><p>王姓男子</p></a>', "https://www.typd.gov.tw/daxi/index.php")).toEqual([{ title: "石門水庫路跑12月6日登場 大溪警部署交管籲提前改道", url: "https://www.typd.gov.tw/daxi/index.php?catid=384&cid=5&id=131276&action=view", date: "2026-12-04" }]); });
  it("各機關內文", () => { expect(bodyOf("<p>標題 發布單位:新建工程處 自1月5日封閉。 相關圖片 圖</p>")).toBe("自1月5日封閉。"); expect(bodyOf("<p>推薦此新聞 中正東路封閉。 | 相關檔案 a.pdf</p>")).toBe("中正東路封閉。"); expect(bodyOf("<p>標題 / 更新日期:2026-11-20 路線:甲路&rarr;乙路。 回上頁 選單</p>")).toBe("路線:甲路→乙路。"); });
  it("「12 月 23 日起」沒有結束日，不能當成已結束", () => { expect(lastDate("115年12月23日起實施管制", "2026-12-18")).toBeUndefined(); expect(lastDate("12月20日至24日夜間銑鋪", "2026-12-18")).toBe("2026-12-24"); });
});

describe("其他縣市通用的列表", () => {
  const page = "https://example.gov.tw/news/list?x=1", L = (h: string) => parseList(h, page);
  it("日期在前、在後或在連結文字裡都讀得到", () => {
    expect(L(`<tr><td>115-12-31</td><td><a href="/a?id=1">北濱外環道維修作業交通管制公告</a></td></tr><tr><td>115-12-21</td><td><a href="/a?id=2">蘇花路廊道路管制措施</a></td></tr>`)).toEqual([{ title: "北濱外環道維修作業交通管制公告", url: "https://example.gov.tw/a?id=1", date: "2026-12-31" }, { title: "蘇花路廊道路管制措施", url: "https://example.gov.tw/a?id=2", date: "2026-12-21" }]);
    expect(L(`<div class="row" role="row"><a href="?id=1&amp;p=1"><span>New</span> 公告安港路道路交通管制</a><div>115/12/30</div></div><div class="row" role="row"><a href="?id=2">公告延平路道路交通管制</a><div>115/12/29</div></div>`).map((n) => [n.title, n.date, n.url])).toEqual([["公告安港路道路交通管制", "2026-12-30", "https://example.gov.tw/news/list?id=1&p=1"], ["公告延平路道路交通管制", "2026-12-29", "https://example.gov.tw/news/list?id=2"]]);
    expect(L(`<a href="/n/1">12 文心路夜間施工封閉車道 2026-12-14</a>`)).toMatchObject([{ title: "文心路夜間施工封閉車道", date: "2026-12-14" }]);
  });
  it("標題裡的活動日期不當成發布日期", () => { expect(L(`<tr><td>115-12-24</td><td><a href="/a">116年1月16日金門馬拉松道路交通管制</a></td></tr>`)[0]!.date).toBe("2026-12-24"); });
  it("沒有日期的選單連結不算公告", () => { expect(L(`<li><a href="/menu">交通管制專區說明頁</a></li><li><a href="javascript:void(0)">關閉選單關閉 115-12-01</a></li>`)).toEqual([]); });
  it("內文從標題後面讀到附件前，不留承辦人", () => { const b = bodyOf(`<title>延平路道路交通管制公告</title><h1>延平路道路交通管制公告</h1><p>承辦人：王先生 12月12日6時至9時，延平路管制車輛通行。</p>相關附件 a.pdf`, "延平路道路交通管制公告"); expect(b).toContain("延平路管制車輛通行"); expect(b).not.toContain("王先生"); expect(b).not.toContain("a.pdf"); });
});
