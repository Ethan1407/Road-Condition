import { describe, expect, it } from "vitest";
import { parseCyclist, parseEventpal, parseEventpalList, parseJoinnow, parseSportsnet, parseTaipeiMarathon, regPeriod, sportOf, type Raw } from "../scripts/collect/events.ts";
import { Fetcher, Refused, robotsAllow } from "../scripts/collect/http.ts";
import { merge } from "../scripts/collect/merge.ts";
import { articleBody, gist, isLead, isReopen, NOTICE_SOURCES, noticeDraft, ntpcBody, parseNotices, parseNtpc } from "../scripts/collect/notices.ts";
import { isFast, parseTimes, pbsDrafts, scrub, type PbsRow } from "../scripts/collect/pbs.ts";
import { inspectEvent } from "../src/lib/event-draft.ts";

const AT = "2026-12-27T19:00:00+08:00";
describe("抓取規矩", () => {
  it("robots.txt：最長的規則優先，指名本程式的規則優先於 *", () => {
    const t = "User-agent: *\nDisallow: /a\nAllow: /a/b\nDisallow: /*.pdf$\n\nUser-agent: OtherBot\nDisallow: /";
    expect([robotsAllow(t, "/a/x"), robotsAllow(t, "/a/b/x"), robotsAllow(t, "/z.pdf"), robotsAllow(t, "/z")]).toEqual([false, true, false, true]);
    expect(robotsAllow("User-agent: TaiwanRoadClosureMap\nDisallow: /\n\nUser-agent: *\nAllow: /", "/x")).toBe(false);
  });
  const site = (pages: Record<string, [number, string]>) => { const asked: string[] = []; return { asked, f: new Fetcher({ gap: 0, cache: null, get: async (u) => { asked.push(new URL(u).pathname); const [status, body] = pages[new URL(u).pathname] ?? [404, ""]; return { status, type: "text/html", body: Buffer.from(body) }; } }) }; };
  it("不允許的頁面完全不發出請求", async () => { const s = site({ "/robots.txt": [200, "User-agent: *\nDisallow: /x"], "/x": [200, "內容"] }); await expect(s.f.text("https://a.test/x")).rejects.toThrow(Refused); expect(s.asked).toEqual(["/robots.txt"]); });
  it("被拒絕或出現機器人驗證就停，不重試", async () => {
    const s = site({ "/no": [403, ""], "/bot": [200, "<title>Just a moment...</title>"] });
    await expect(s.f.text("https://a.test/no")).rejects.toThrow("網站拒絕"); await expect(s.f.text("https://a.test/bot")).rejects.toThrow("機器人驗證"); expect(s.asked.filter((x) => x === "/no")).toHaveLength(1);
  });
  it("robots.txt 連線失敗會再試一次，並說出真正原因", async () => {
    let n = 0; const err = Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } }), make = (bad: number) => { n = 0; return new Fetcher({ gap: 0, cache: null, get: () => (++n <= bad ? Promise.reject(err) : Promise.resolve({ status: 200, type: "text/plain", body: Buffer.from("") })) }); };
    await expect(make(1).text("https://a.test/x")).resolves.toBe(""); await expect(make(9).text("https://a.test/x")).rejects.toThrow("ECONNRESET");
  });
  it("讀不到 robots.txt 時先不抓", async () => { await expect(site({ "/robots.txt": [503, ""], "/x": [200, "a"] }).f.text("https://a.test/x")).rejects.toThrow("robots.txt"); });
});

describe("賽事解析", () => {
  it("跑者廣場：年份由今天推算，距離不夾雜按鈕說明", () => {
    const td = (s: string) => `<td>${s}</td>`, h = `<table id="GridView1"><tr>${[td("1"), td('<a href="http://a.test/">甲路跑</a>'), td(""), td("1/10 (日) 06:30"), td("台北市 總統府"), td('<button title="限額:900" class="limit">21K</button><button>5K</button>'), td("主辦"), td("9月1日 ~ 10月2日")].join("")}</tr></table>`;
    expect(parseTaipeiMarathon(h, "2026-12-27")).toMatchObject([{ name: "甲路跑", startDate: "2027-01-10", startTime: "06:30", city: "臺北市", distances: ["21K"], url: "http://a.test/", opensAt: "2026-09-01T00:00:00+08:00", closesAt: "2026-10-02T23:59:59+08:00" }].map(({ distances, ...x }) => { void distances; return x; }));
    expect(parseTaipeiMarathon(h, "2026-12-27")[0]!.distances).toEqual(["21K", "5K"]);
  });
  it("路跑協會：單引號連結、頁尾不混進距離", () => {
    const h = "<tr><td>x</td><td>04/11(日)</td><td><a href='http://b.test/'>乙路跑</a></td><td>臺北市大佳</td><td>21K / 5K</td></tr></table><p>頁尾 / 電話</p>";
    expect(parseSportsnet(h, 2027)).toMatchObject([{ startDate: "2027-04-11", url: "http://b.test/", distances: ["21K", "5K"] }]);
  });
  it("Joinnow：沒有年份就不收，不猜", () => { const row = (n: string) => `<tr data-id="9"><td>02/27</td><td>路跑</td><td>高雄市</td><td>${n}</td><td>某地</td><td><span>5K</span></td></tr>`; expect(parseJoinnow(row("丙路跑"))).toEqual([]); expect(parseJoinnow(row("2027丙路跑"))).toMatchObject([{ startDate: "2027-02-27", city: "高雄市" }]); });
  it("騎士協會：日期取自標題，沒日期的列為缺日期", () => {
    const h = '<h3>20270409-11 環花東國際自行車賽</h3><a href="event_txt.asp?pno=1">x</a><h3>2027春季KOM系列-建大武嶺盃</h3><a href="event_txt.asp?pno=2">x</a>';
    expect(parseCyclist(h)).toMatchObject([{ startDate: "2027-04-09", endDate: "2027-04-11" }, { startDate: "", missing: "日期" }]);
  });
  it("只寫已截止、沒有日期時保留截止狀態", () => { expect(regPeriod("已截止", "2027-01-01")).toEqual({ closed: true }); expect(regPeriod("", "2027-01-01")).toEqual({}); });
  it("報名截止早於開始（網站打錯）不採用", () => { expect(regPeriod("8月20日 ~ 8月12日", "2026-11-01")).toEqual({}); });
  it("活動咖：名稱看首頁，日期和地點看簡章；找不到日期就不收", () => {
    const id = "42096baa-afc9-4bd7-8403-27454750e632", li = (t: string) => `<a href="x/ActivityIndex.action?showTabContent&seqno=${id}" title="${t}">`;
    expect(parseEventpalList(li("2027梅山36彎自行車挑戰賽") + li("2026 臺灣國際觀鳥馬拉松").replaceAll("42096baa", "52096baa"))).toMatchObject([{ name: "2027梅山36彎自行車挑戰賽" }]);
    expect(parseEventpal("<p>活動日期 ： 116年02月21日(星期日)</p><p>除活動地點當地遇豪大雨</p><p>集合地點：臺北市立福安國中 (操場)</p>", "某路跑", "https://a.test/")).toMatchObject([{ startDate: "2027-02-21", place: "臺北市立福安國中", city: "臺北市" }]);
    expect(parseEventpal("<p>報名日期 116年1月1日</p>", "某路跑", "https://a.test/")).toEqual([]);
  });
  it("運動類型", () => { expect(["臺北女子二鐵賽", "陽金P字山道 NeverStop", "金門馬拉松", "自行車道路跑"].map(sportOf)).toEqual(["triathlon", "cycling", "running", "running"]); });
});

describe("跨站合併", () => {
  const raw = (source: string, name: string, startDate: string, o: Partial<Raw> = {}): Raw => ({ source, page: `https://${source}.test/`, name, startDate, distances: [], ...o });
  const run = (...r: Raw[]) => merge(r, { a: 1, b: 3 }, AT).map((m) => m.draft);
  it("同日、名稱相近就合成一場，保留兩個來源，名稱用較可信的", () => {
    const d = run(raw("a", "2027 台北渣打公益馬拉松", "2027-01-10", { city: "臺北市", distances: ["42K"] }), raw("b", "2027渣打臺北公益馬拉松", "2027-01-10"));
    expect(d).toHaveLength(1); expect(d[0]!.event).toMatchObject({ name: "2027渣打臺北公益馬拉松", distances: ["42K"], venue: { city: "臺北市" } }); expect(d[0]!.event.sources.map((s) => s.name)).toEqual(["b", "a"]);
  });
  it("同日但縣市不同、或名稱不同，都不合併", () => { expect(run(raw("a", "ZEPRO 半程馬拉松", "2027-03-07", { city: "新北市" }), raw("b", "ZEPRO 半程馬拉松", "2027-03-07", { city: "高雄市" }))).toHaveLength(2); expect(run(raw("a", "新光女子路跑", "2027-04-11"), raw("b", "TS WOMEN RUN", "2027-04-11"))).toHaveLength(2); });
  it("同一場但日期對不上：不合併，兩邊都標出疑問", () => { const d = run(raw("a", "2027日月潭環湖路跑", "2027-03-07"), raw("b", "2027日月潭環湖路跑", "2027-03-14")); expect(d).toHaveLength(2); expect(d.every((x) => x.issues.length === 1)).toBe(true); });
  it("重跑時編號不變", () => { const r = raw("a", "2027某某路跑", "2027-03-07"); expect(run(r)[0]!.event.id).toBe(run(r)[0]!.event.id); });
  it("「臺北市立」的學校名稱不會被切斷", () => { expect(run(raw("a", "某某路跑", "2027-03-07", { place: "臺北市立福安國中", city: "臺北市" }))[0]!.event.venue.name).toBe("臺北市立福安國中"); });
  it("缺縣市擋下，平日只提醒", () => { const d = run(raw("a", "2027某某路跑", "2027-03-03"))[0]!; expect(inspectEvent(d, "2026-12-27")).toEqual({ blocking: ["沒有縣市"], warnings: ["日期是平日，請確認"] }); });
});

describe("警廣施工", () => {
  const T = (s: string, d = "2026-12-24") => { const r = parseTimes(s, d); return "windows" in r ? r.windows.map((w) => `${w.start.slice(5, 16)}/${w.end.slice(5, 16)}`) : r.reason; };
  it("時間寫法", () => {
    expect(T("時間:22:00隔日06:00")).toEqual(["12-24T22:00/12-25T06:00"]); expect(T("時間:0620~1200 管制範圍")).toEqual(["12-24T06:20/12-24T12:00"]);
    expect(T("預定於12月28日至30日晚上10時至至隔日上午6時止")).toEqual(["12-28T22:00/12-29T06:00", "12-29T22:00/12-30T06:00", "12-30T22:00/12-31T06:00"]);
    expect(T("12月28日至29日每日上午10時30分至下午17時")).toEqual(["12-28T10:30/12-28T17:00", "12-29T10:30/12-29T17:00"]);
  });
  it("「某日某時到某日某時」是一段連續管制，可跨年", () => { expect(T("時間:12/25.13時~116/1/2.12時 管制路段")).toEqual(["12-25T13:00/01-02T12:00"]); });
  it("連續管制寫「晚間、下午」也讀得懂", () => { expect(T("將於11/30晚間21時至12/2下午18時止", "2026-11-21")).toEqual(["11-30T21:00/12-02T18:00"]); expect(T("12/5上午9時至12/6下午3時", "2026-12-01")).toEqual(["12-05T09:00/12-06T15:00"]); });
  it("好幾段或沒寫時間就留白，不猜", () => { expect(T("115/12/7~116/1/15.每日22~隔日06時 第一階段115/12/7~116/1/4")).toBe("公告有好幾段日期"); expect(T("上午8時至8時30分 中午12時至12時30分")).toBe("公告有好幾段時間"); expect(T("外側車道封閉")).toBe("公告沒有寫明時間"); });
  const row = (o: Partial<PbsRow>): PbsRow => ({ UID: "1-0", srcdetail: "新工處", roadtype: "道路施工", areaNm: "", road: "", comment: "忠孝東路.封閉施工.時間:22:00~隔日06:00", happendate: "2026-12-27", happentime: "", modDttm: "2026-12-27 10:00", x1: "121.5654", y1: "25.033", direction: "", ...o }), run = (...r: PbsRow[]) => pbsDrafts(r, "2026-12-27", AT);
  it("路線留白並說明原因，不自己畫", () => { const d = run(row({})).drafts[0]!; expect(d.closure.segments[0]).toMatchObject({ geometry: null, name: "忠孝東路" }); expect(d.closure.city).toEqual(["taipei"]); });
  it("只封一個車道不算全線", () => { expect(run(row({ comment: "麥帥一橋.左側車道.封閉施工.時間:23:00~隔日06:00" })).drafts[0]!.closure.severity).toBe("partial"); });
  it("排除座標和文字對不起來的、汽車專用道路、民眾回報、已結束", () => {
    expect(run(row({ x1: "119", y1: "24" }), row({ UID: "6", srcdetail: "公路局南區養護工程分局" }), row({ UID: "8", areaNm: "臺中市-和平區" }), row({ UID: "2", areaNm: "國道1號" }), row({ UID: "3", srcdetail: "熱心聽眾" }), row({ UID: "4", comment: "高楠公路封閉施工" }), row({ UID: "5", happendate: "2026-12-20" })).drafts).toEqual([]);
  });
  it("其他縣市也收，縣市由座標判斷", () => { expect(run(row({ x1: "120.3", y1: "22.63", srcdetail: "" })).drafts[0]!.closure.city).toEqual(["kaohsiung"]); });
  it("同一件事只留最新版", () => { expect(run(row({ UID: "7-0" }), row({ UID: "7-1", comment: "忠孝西路.封閉施工.時間:22:00~隔日05:00" })).drafts.map((d) => d.closure.segments[0]!.name)).toEqual(["忠孝西路"]); });
  it("去掉電話和記者姓名", () => { expect(scrub("洽02-2345-6789或0912-345-678")).toBe("洽（電話省略）或（電話省略）"); expect(JSON.stringify(run(row({ srcdetail: "新工處記者王小明" })).drafts)).not.toContain("王小明"); });
  it("交通局標題清單", () => { expect(parseNotices('<tr><td><a href="News_Content.aspx?n=1&amp;s=2" title="x">樂群三路管制</a></td><td>115-12-04</td></tr>', "https://dot.gov.taipei/News.aspx")).toEqual([{ title: "樂群三路管制", url: "https://dot.gov.taipei/News_Content.aspx?n=1&s=2", date: "2026-12-04" }]); });
});

describe("機關公告", () => {
  const heo = NOTICE_SOURCES.find((s) => s.id === "heo")!, n = (title: string, date = "2026-12-20") => ({ title, date, url: "https://heo.gov.taipei/News_Content.aspx?n=1&s=ABC123" }), make = (title: string, body = "", date?: string) => noticeDraft(n(title, date), body, heo, "2026-12-27", AT);
  it("自行車道封閉做成河濱草稿，附原公告連結，路線留白", () => {
    const d = make("「圓山觀景台至下游溜冰場旁自行車道」 1/5-1/7 因施工封閉", "北市水利處將於1/5晚間21時至1/7下午18時止進行工程，屆時將封閉部分車道。負責施工的人員表示感謝。"); if ("skip" in d) throw new Error(d.skip);
    expect(d.closure).toMatchObject({ id: "2026-12-20-heo-abc123", category: "riverside", severity: "partial", title: "圓山觀景台至下游溜冰場旁自行車道", windows: [{ start: "2027-01-05T21:00:00+08:00", end: "2027-01-07T18:00:00+08:00" }] });
    expect(d.closure.segments[0]!.geometry).toBeNull(); expect(d.excerpt).not.toContain("感謝");
  });
  it("已結束的不收；看標題就知道，不用抓內文", () => { expect(make("「寶橋下往下游處堤外自行車道」 11/3-4 因施工封閉", "", "2026-11-01")).toEqual({ skip: "已結束" }); });
  it("日期和封閉分兩句寫也讀得到，最後一天不多算一晚", () => {
    const d = make("寶橋下往下游處堤外自行車道 1/3-4 因施工封閉", "北市水利處表示,「寶橋下往下游處堤外自行車道」將於116年1月3日至4日(夜間22:00時起至隔日下午18:00止)進行銑刨加鋪工程(遇雨順延)。考量施工期間有重型機具,此路段將全面封閉以利施工。敬請見諒。"); if ("skip" in d) throw new Error(d.skip);
    expect(d.closure).toMatchObject({ severity: "full", windows: [{ start: "2027-01-03T22:00:00+08:00", end: "2027-01-04T18:00:00+08:00" }] }); expect(d.excerpt).not.toContain("見諒");
  });
  it("去掉發稿聯絡資料和受訪者姓名", () => { const s = gist("某路封閉", "發稿單位:新工處 聯絡人:王小明 聯絡電話:02-23456789 新聞聯絡人:橋隧科長李大華 聯絡電話:02-23456788 某路1月5日22時封閉。工務所主任陳小美說明,1月6日6時前封閉。"); expect(s).not.toMatch(/王小明|李大華|陳小美|2345/); expect(s).toContain("主任說明"); expect(scrub("聯絡人:橋隧科長李大華 電話")).not.toContain("李大華"); });
  it("汽車專用道路：河濱自行車道用高架橋當地標不算，兼有一般道路的要收", () => { expect(["水快(青年路至萬大路)往士林方向", "市民高架道路(光復匝道至建國匝道) 西向路面更新", "基隆河左岸新生高架橋至中山橋間自行車道", "板橋區環河快速道路4匝道、中和區橋和路 8月29日起銑鋪"].map(isFast)).toEqual([true, true, false, false]); });
  it("疏散門：只出不進是封閉，陸續開啟是解除", () => { expect(make("北市今(28)日18時起執行全市疏散門「只出不進」管制", "", "2026-12-28")).toMatchObject({ closure: { category: "floodgate" } }); expect(isReopen(n("北市今(9)日18時起 除基隆河以下越堤道維持封閉 其餘疏散門陸續開啟"))).toBe(true); });
  it("新北內文取「內容」到聯絡人之前", () => { expect(ntpcBody("<p>內 容: 【新北市訊】1月5日封閉。 主辦單位聯絡人:王小明</p>")).toBe("【新北市訊】1月5日封閉。"); });
  it("姓名在職稱前面也去掉，單位名不動", () => { expect(scrub("通行。 王小明主任,本次施工")).toBe("通行。 主任,本次施工"); expect(scrub("養工處處長說明,新工處科長表示")).toBe("養工處處長說明,新工處科長表示"); });
  it("片段有長度上限，並去掉電話", () => { const s = gist("標題", "12/5封閉，洽02-2345-6789。".repeat(80)); expect(s.length).toBeLessThanOrEqual(500); expect(s).not.toContain("2345"); });
  it("內文取自結構化欄位", () => { expect(articleBody('{"articleBody" : "\\r\\n<p>甲&nbsp;乙</p>"}')).toBe("甲 乙"); expect(articleBody("<p>x</p>")).toBe(""); });
  it("線索排除完工、招標等新聞", () => { expect(["樂群三路交通管制", "金龍路路面更新完成 管制解除", "颱風撤離工程招標 封閉"].map((t) => isLead(n(t)))).toEqual([true, false, false]); });
  it("花季公告標題沒有寫管制也要當線索", () => { expect(["陽明山花季請搭乘大眾運具上山賞花踏青", "陽明山花季登場 交通措施報您知！"].map((t) => isLead(n(t)))).toEqual([true, true]); });
  it("天燈節公告標題沒有寫管制也要當線索", () => { expect(isLead(n("2027新北市平溪天燈節2月20日登場 請搭乘接駁車"))).toBe(true); });
  it("新北列表：解開編碼網址，去掉機關名", () => { expect(parseNtpc('<a href="home.jsp&#x3f;id&#x3d;1&amp;dataserno&#x3d;ab">115-12-05 成蘆橋分隔島拆除工程 新北市政府工務局</a>', "https://www.publicwork.ntpc.gov.tw/")).toEqual([{ title: "成蘆橋分隔島拆除工程", url: "https://www.publicwork.ntpc.gov.tw/home.jsp?id=1&dataserno=ab", date: "2026-12-05" }]); });
});
