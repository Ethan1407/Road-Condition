import { describe, expect, it } from "vitest";
import { activeBetween, activeOn, monthsOf } from "../src/lib/closures.ts";
import { addDays, datedWindow, isDate, today, windowText } from "../src/lib/time.ts";
import { closureWhen } from "../src/lib/closure-text.ts";
import { filterEvents, regStatus, toIcs } from "../src/lib/events.ts";
import { closureSchema, eventSchema } from "../src/lib/schema.ts";
import { closure, event } from "./helpers.ts";

describe("台北日期", () => {
  it("UTC 前一天傍晚已經是台北隔天", () => {
    expect(today(Date.parse("2026-12-31T15:59:59Z"))).toBe("2026-12-31");
    expect(today(Date.parse("2026-12-31T16:00:00Z"))).toBe("2027-01-01");
  });
  it("拒絕不存在的日期，跨年加減正確", () => {
    expect(isDate("2027-02-29")).toBe(false); expect(isDate("2028-02-29")).toBe(true); expect(isDate("abc")).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("跨日時段顯示日期", () => {
    const w = closure().windows[0]!;
    expect(windowText(w, "2026-12-31")).toBe("2026/12/31 22:00 到 2027/1/1 03:00"); expect(windowText(w, "2027-01-01")).toBe("2026/12/31 22:00 到 2027/1/1 03:00"); expect(datedWindow(w)).toBe("2026/12/31 22:00 到 2027/1/1 03:00");
    const n = { start: "2027-01-02T22:00:00+08:00", end: "2027-01-03T03:00:00+08:00" }; expect(windowText(n, "2027-01-02")).toBe("22:00 到隔天 03:00"); expect(windowText(n, "2027-01-03")).toBe("1/2 22:00 到 1/3 03:00"); expect(datedWindow(n)).toBe("1/2 22:00 到隔天 03:00");
    expect(windowText({ start: "2026-12-31T18:00:00+08:00", end: "2027-01-01T00:00:00+08:00" }, "2026-12-31")).toBe("18:00–24:00");
  });
  it("跨多天的時段兩邊都寫日期，中間的日子另外寫整天", () => {
    const w = { start: "2026-12-26T09:00:00+08:00", end: "2026-12-31T21:00:00+08:00" };
    expect(windowText(w, "2026-12-31")).toBe("12/26 09:00 到 12/31 21:00"); expect(windowText(w, "2026-12-26")).toBe("12/26 09:00 到 12/31 21:00");
    expect(windowText(w, "2026-12-28")).toBe("整天封閉，到 12/31 21:00"); expect(datedWindow(w)).toBe("12/26 09:00 到 12/31 21:00");
    expect(windowText({ start: "2027-01-01T00:00:00+08:00", end: "2027-01-02T00:00:00+08:00" }, "2027-01-01")).toBe("整天");
    expect(windowText({ start: "2027-01-01T00:00:00+08:00", end: "2027-01-03T00:00:00+08:00" }, "2027-01-02")).toBe("整天封閉，到 1/2");
    expect(windowText({ start: "2027-01-01T08:00:00+08:00", end: "2027-01-02T09:00:00+08:00" }, "2027-01-01")).toBe("1/1 08:00 到 1/2 09:00"); // 超過 24 小時不算跨夜
    expect(datedWindow({ start: "2026-03-01T08:00:00+08:00", end: "2027-06-30T17:00:00+08:00" })).toBe("2026/3/1 08:00 到 2027/6/30 17:00");
  });
  it("兩個時段都列出；三個以上先寫正在封閉或最近的一個，不寫成一整段", () => {
    const at = (d: string) => ({ start: `${d}T13:00:00+08:00`, end: `${d}T18:00:00+08:00` }), c = closure({ windows: [at("2026-12-25"), at("2026-12-28"), at("2027-01-01")] }), now = Date.parse("2026-12-28T15:00:00+08:00");
    expect(closureWhen(activeBetween([c], Date.parse("2026-12-25T00:00:00+08:00"), "2027-01-05")[0]!, null)).toBe("12/25 13:00–18:00，另有 2 個時段");
    expect(closureWhen(activeBetween([c], now, "2027-01-05")[0]!, null, now)).toBe("12/28 13:00–18:00、1/1 13:00–18:00");
  });
  it("各路段時間不同時附上路段名稱；影響最長的先寫，正在封閉的優先", () => {
    const s = closure().segments[0]!, seg = (name: string, km: number, a: string, b: string) => ({ ...s, name, geometry: { type: "LineString" as const, coordinates: [[121.5, 25], [121.5 + km / 100, 25]] as [number, number][] }, windows: [{ start: `2027-01-01T${a}:00+08:00`, end: `2027-01-01T${b}:00+08:00` }] });
    const two = [seg("市府路（松高路口）", 0.1, "00:00", "14:30"), seg("仁愛路四段（甲路至乙路）", 2, "05:00", "07:30"), seg("仁愛路三段", 1, "05:00", "07:30")], when = (segments: typeof two, at = 0) => closureWhen(activeOn([closure({ segments })], "2027-01-01")[0]!, "2027-01-01", at);
    expect(when(two)).toBe("05:00–07:30 仁愛路四段等；00:00–14:30 市府路");
    const three = [...two, seg("基隆路", 5, "10:00", "11:00")]; expect(when(three)).toBe("10:00–11:00，另有 2 個時段"); expect(when(three, Date.parse("2027-01-01T02:00:00+08:00"))).toBe("00:00–14:30，另有 2 個時段"); expect(when(three, Date.parse("2027-01-01T12:00:00+08:00"))).toBe("00:00–14:30，另有 2 個時段");
  });
});

describe("當天有效的封路", () => {
  it("跨午夜的管制兩天都查得到，前後一天查不到", () => {
    const c = [closure()];
    expect(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"].map((d) => activeOn(c, d).length)).toEqual([0, 1, 1, 0]);
  });
  it("剛好在午夜結束的管制不算隔天", () => {
    expect(activeOn([closure({ windows: [{ start: "2026-12-31T20:00:00+08:00", end: "2027-01-01T00:00:00+08:00" }] })], "2027-01-01")).toHaveLength(0);
  });
  it("時間軸：開始時算封閉，結束時算開放", () => {
    const at = (m: number) => activeOn([closure({ windows: [{ start: "2027-01-05T06:00:00+08:00", end: "2027-01-05T10:00:00+08:00" }] })], "2027-01-05", m).length;
    expect([359, 360, 599, 600].map(at)).toEqual([0, 1, 1, 0]);
  });
  it("路段有自己的時段時，不用整體時段", () => {
    const base = closure().segments[0]!;
    const c = closure({ windows: [{ start: "2027-01-05T06:00:00+08:00", end: "2027-01-05T10:00:00+08:00" }], segments: [base, { ...base, name: "早開放", windows: [{ start: "2027-01-05T06:00:00+08:00", end: "2027-01-05T08:00:00+08:00" }] }] });
    expect(activeOn([c], "2027-01-05", 9 * 60)[0]!.segments.map((s) => s.segment.name)).toEqual(["測試路"]);
  });
  it("沒有結束日的每日管制，開放時段內查不到、之後每天都有", () => {
    const c = [closure({ windows: [], daily: { from: "2026-11-09", until: null, closed: [{ start: "00:00", end: "08:00" }, { start: "08:30", end: "24:00" }] } })];
    expect(activeOn(c, "2026-11-08")).toHaveLength(0); expect(activeOn(c, "2030-05-01")).toHaveLength(1);
    expect(activeOn(c, "2027-01-05", 485)).toHaveLength(0); expect(activeOn(c, "2027-01-05", 23 * 60 + 59)).toHaveLength(1);
    expect(monthsOf(c[0]!)).toEqual({ months: [], openFrom: "2026-11" });
  });
  it("一段期間：不含已結束和太晚的，每日管制只列一天，取消的不列", () => {
    const now = Date.parse("2027-01-05T12:00:00+08:00"), one = (id: string, start: string, end: string) => closure({ id, windows: [{ start: start + ":00+08:00", end: end + ":00+08:00" }] });
    const list = [one("test-over", "2027-01-05T06:00", "2027-01-05T10:00"), one("test-now", "2027-01-05T06:00", "2027-01-05T13:00"), one("test-last", "2027-01-11T23:00", "2027-01-12T05:00"), one("test-late", "2027-01-12T00:00", "2027-01-12T05:00"), closure({ id: "test-cancelled", status: "cancelled" }),
      closure({ id: "test-daily", windows: [], daily: { from: "2026-11-09", until: null, closed: [{ start: "00:00", end: "08:00" }] } }), closure({ id: "test-daily-over", windows: [], daily: { from: "2026-11-09", until: "2027-01-05", closed: [{ start: "00:00", end: "08:00" }] } })];
    const r = activeBetween(list, now, "2027-01-11"); expect(r.map((x) => x.closure.id)).toEqual(["test-now", "test-daily", "test-last"]);
    expect(r[1]!.segments[0]!.windows).toEqual([{ start: "2027-01-06T00:00:00+08:00", end: "2027-01-06T08:00:00+08:00" }]);
  });
  it("取消的和被取代的不顯示", () => {
    const old = closure({ id: "test-old" }), next = closure({ id: "test-new", supersedes: ["test-old"] });
    expect(activeOn([old, next], "2026-12-31").map((a) => a.closure.id)).toEqual(["test-new"]);
    expect(activeOn([closure({ status: "cancelled" })], "2026-12-31")).toHaveLength(0);
  });
  it("種類篩選", () => expect(activeOn([closure()], "2026-12-31", null, ["riverside"])).toHaveLength(0));
  it("跨月的封路放進每個月", () => expect(monthsOf(closure()).months).toEqual(["2026-12", "2027-01"]));
});

describe("資料驗證", () => {
  const fails = (v: unknown) => !closureSchema.safeParse(v).success;
  it("正常資料通過", () => { expect(fails(closure())).toBe(false); expect(eventSchema.safeParse(event()).success).toBe(true); });
  it("擋下錯誤的封路", () => {
    expect(fails(closure({ windows: [{ start: "2027-01-01T10:00:00+08:00", end: "2027-01-01T09:00:00+08:00" }] }))).toBe(true);
    expect(fails(closure({ windows: [{ start: "2027-01-01T10:00:00Z", end: "2027-01-01T11:00:00Z" }] }))).toBe(true);
    expect(fails(closure({ windows: [] }))).toBe(true);
    expect(fails(closure({ basis: "organizer" }))).toBe(true);
    expect(fails(closure({ verifiedAt: undefined }))).toBe(true);
    expect(fails({ ...closure(), phone: "x" })).toBe(true);
    const s = closure().segments[0]!;
    expect(fails(closure({ segments: [{ ...s, geometry: { type: "LineString", coordinates: [[25, 121.5], [25, 121.6]] } }] }))).toBe(true);
    expect(fails(closure({ sources: [{ name: "x", url: "javascript:alert(1)", fetchedAt: "2026-12-27T00:00:00+08:00" }] }))).toBe(true);
  });
});

describe("活動", () => {
  const now = Date.parse("2026-12-27T12:00:00+08:00");
  it("報名狀態依現在時間計算", () => {
    const r = (registration: Parameters<typeof event>[0] extends infer P ? NonNullable<P> extends { registration?: infer R } ? NonNullable<R> : never : never) => regStatus(event({ registration }), now);
    expect(r({})).toBe("unknown"); expect(r({ closed: true })).toBe("closed"); expect(r({ opensAt: "2027-01-01T00:00:00+08:00" })).toBe("upcoming");
    expect(r({ closesAt: "2026-12-27T12:00:00+08:00" })).toBe("open"); expect(r({ closesAt: "2026-12-27T11:59:59+08:00" })).toBe("closed");
    expect(r({ closesAt: "2026-12-31T00:00:00+08:00", soldOut: true })).toBe("sold_out");
  });
  it("即將舉行由近到遠、過去由新到舊；多日活動進行中不算過去", () => {
    const list = [event({ id: "a", startDate: "2027-02-01" }), event({ id: "b", startDate: "2026-12-01" }), event({ id: "c", startDate: "2026-12-26", endDate: "2026-12-28" }), event({ id: "d", startDate: "2026-12-20" })];
    expect(filterEvents(list, { tab: "upcoming" }, "2026-12-27", now).map((e) => e.id)).toEqual(["c", "a"]);
    expect(filterEvents(list, { tab: "past" }, "2026-12-27", now).map((e) => e.id)).toEqual(["d", "b"]);
  });
  it("搜尋時台和臺相同，可依縣市、運動、日期篩選", () => {
    const list = [event({ name: "臺北單車日" })], n = (f: object) => filterEvents(list, { tab: "upcoming", ...f }, "2026-12-27", now).length;
    expect([n({ q: "台北" }), n({ q: "高雄" }), n({ city: "臺北市" }), n({ city: "臺中市" }), n({ sport: "running" }), n({ from: "2027-01-11" }), n({ to: "2027-01-10" })]).toEqual([1, 0, 1, 0, 0, 0, 1]);
  });
  it("ics：跳脫字元、UTC 時間、每行不超過 75 bytes", () => {
    const ics = toIcs(event({ name: "測試,賽事;" + "很長的名稱".repeat(12), startTime: "06:30" }), "2026-12-27T00:00:00+08:00");
    expect(ics).toContain("SUMMARY:測試\\,賽事\\;"); expect(ics).toContain("DTSTART:20270109T223000Z");
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true); expect(ics.replaceAll("\r\n ", "")).toContain("很長的名稱".repeat(12));
    expect(toIcs(event(), "2026-12-27T00:00:00+08:00")).toContain("DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270111");
  });
});
