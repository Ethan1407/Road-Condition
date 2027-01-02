import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOTICE_SOURCES } from "../scripts/collect/notices.ts";
import { GET as LIVE } from "../src/app/api/live/route.ts";
import { GET as STATUS } from "../src/app/api/status/route.ts";
import { rank } from "../src/app/sitemap.ts";
import { activeBetween, arrangeSpan } from "../src/lib/closures.ts";
import { eventLd, ldText } from "../src/lib/event-ld.ts";
import { canRead } from "../src/lib/no-read.ts";
import { reportLinks } from "../src/lib/report.ts";
import { closureSchema, type Closure, type SportsEvent } from "../src/lib/schema.ts";
import { closure } from "./helpers.ts";

const files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
describe("授權", () => {
  it("腳本不得連到底圖服務：對方不允許用自動方式收集資料", () => { expect(files("scripts").filter((f) => /tiles\.openfreemap\.org|BASEMAP_STYLE/.test(fs.readFileSync(f, "utf8")))).toEqual([]); });
  it("robots.txt 禁止的桃園交警大隊已停用，也不會從其他地方讀", () => { for (const id of ["tytpd", "tytpdinfo"]) expect(NOTICE_SOURCES.find((s) => s.id === id)!.refuses, id).toBe(true); expect(canRead("https://traffic2.tyhp.gov.tw/index-15")).toBe(false); });
});

const R = (id = "2027-01-01-x") => ({ title: "吳興街封路 <b>&?", id, path: `/?date=2027-01-01&id=${id}` });
describe("回報", () => {
  it("沒有填信箱和表單時只有 GitHub", () => { expect(reportLinks(R(), { form: null, email: null }).map((l) => l.kind)).toEqual(["github"]); expect(reportLinks(undefined, { form: null, email: null })[0]!.href).toMatch(/^https:\/\/github\.com\//); });
  it("有填就優先顯示，自動帶入標題、編號和網址，沒有別的內容", () => {
    const l = reportLinks(R(), { form: "https://docs.google.com/forms/d/e/x/viewform?entry.1={title}&entry.2={id}&entry.3={url}", email: "a@example.com" }); expect(l.map((x) => x.kind)).toEqual(["form", "email", "github"]);
    const form = new URL(l[0]!.href).searchParams; expect(form.get("entry.1")).toBe(R().title); expect(form.get("entry.2")).toBe(R().id); expect(form.get("entry.3")).toBe(`https://road-condition.vercel.app${R().path}`); expect([...form.keys()]).toHaveLength(3);
    const gh = new URL(l[2]!.href).searchParams; expect(gh.get("title")).toContain(R().title); expect(gh.get("what")).toContain(R().id); expect([...gh.keys()].sort()).toEqual(["template", "title", "what"]);
  });
});
describe("即時介面不收參數", () => {
  it("有多餘參數就轉到沒有參數的網址，不執行抓取", async () => {
    const real = globalThis.fetch; let asked = 0; globalThis.fetch = (() => { asked++; return Promise.reject(new Error("不該抓")); }) as typeof fetch;
    try { for (const [p, GET] of [["/api/live", LIVE], ["/api/status", STATUS]] as const) for (const q of ["?x=1", "?", "?_=123&y"]) { const r = await GET(new Request(`http://localhost${p}${q}`)); expect(r.status).toBe(308); expect(r.headers.get("location")).toBe(p); expect(r.headers.get("cache-control")).toContain("s-maxage"); } } finally { globalThis.fetch = real; }
    expect(asked).toBe(0);
  });
});
describe("外部文字和網址不可信", () => {
  const c = closure();
  it("只接受 http 和 https 的連結", () => { for (const url of ["javascript:alert(1)", "data:text/html,x", "JaVaScRiPt:alert(1)", "//evil", "ftp://a.b/c", " javascript:alert(1)", "vbscript:x"]) expect(closureSchema.safeParse({ ...c, sources: [{ ...c.sources[0], url }] }).success, url).toBe(false); });
  it("結構化資料裡的標籤不會結束 script", () => { const t = ldText({ name: "</script><script>alert(1)</script><!--" }); expect(t).not.toContain("<"); expect((JSON.parse(t) as { name: string }).name).toContain("</script>"); });
  it("網頁沒有把外部文字當 HTML 插入", () => { const bad = files("src").filter((f) => /\.tsx?$/.test(f) && /innerHTML|insertAdjacentHTML|document\.write|setHTML|outerHTML/i.test(fs.readFileSync(f, "utf8"))).map((f) => path.basename(path.dirname(f)) + "/" + path.basename(f)); expect(bad.sort()).toEqual(["[id]/page.tsx", "app/layout.tsx"]); });
});
describe("活動結構化資料", () => {
  const e = { id: "2027-03-07-a", name: "甲", sport: "cycling", status: "scheduled", startDate: "2027-03-07", venue: { name: "大佳" }, distances: [], sources: [], registration: {}, closureStatus: "not_announced" } as unknown as SportsEvent;
  it("沒有的欄位不填", () => { expect(Object.keys(eventLd(e)).sort()).toEqual(["@context", "@type", "eventStatus", "location", "name", "startDate", "url"]); expect(eventLd(e).startDate).toBe("2027-03-07"); });
  it("取消和改期", () => { expect(eventLd({ ...e, status: "cancelled" }).eventStatus).toContain("EventCancelled"); expect(eventLd({ ...e, status: "postponed" }).eventStatus).toContain("EventPostponed"); expect(eventLd({ ...e, startTime: "06:30", previousDates: [{ startDate: "2027-02-01" }] } as SportsEvent)).toMatchObject({ eventStatus: "https://schema.org/EventRescheduled", previousStartDate: "2027-02-01", startDate: "2027-03-07T06:30:00+08:00" }); });
  it("辦完的活動在網站地圖裡優先順序較低", () => { expect([rank("2027-02-01", "2027-01-01"), rank("2026-12-20", "2027-01-01"), rank("2026-08-01", "2027-01-01")].map((r) => r.priority)).toEqual([0.5, 0.2, 0.1]); });
});
describe("看半年時的順序", () => {
  const now = Date.parse("2027-01-02T10:00:00+08:00"), w = (a: string, b: string) => [{ start: `${a}T08:00:00+08:00`, end: `${b}T17:00:00+08:00` }];
  const go = (...l: Closure[]) => { const s = arrangeSpan(activeBetween(l, now, "2027-07-01"), now), ids = (x: { closure: Closure }[]) => x.map((i) => i.closure.id); return [ids(s.soon), ids(s.rest), ids(s.long)]; };
  const mk = (id: string, a: string, b: string, o: Partial<Closure> = {}) => closure({ id, windows: w(a, b), category: "roadwork", title: "巷弄施工", ...o });
  it("未來 7 天的在前；從去年開始的長期施工收合", () => { expect(go(mk("old", "2026-11-01", "2027-06-30"), mk("far", "2027-03-01", "2027-03-02"), mk("week", "2027-01-09", "2027-01-09"), mk("day8", "2027-01-10", "2027-01-10"))).toEqual([["week"], ["far", "day8"].sort((x) => (x === "day8" ? -1 : 1)), ["old"]]); });
  it("省道和河濱的長期全線封閉不收合，部分管制才收合", () => {
    expect(go(mk("road", "2026-11-01", "2027-06-30", { title: "台7線大漢橋", severity: "full" }), mk("river", "2026-11-01", "2027-06-30", { category: "riverside", severity: "full" }), mk("part", "2026-11-01", "2027-06-30", { title: "台7線", severity: "partial" }))).toEqual([["road", "river"], [], ["part"]]);
  });
});
describe("GitHub Actions", () => {
  const flows = files(".github/workflows").map((f) => [path.basename(f), fs.readFileSync(f, "utf8")] as const);
  it("固定版本雜湊、寫明權限，外部的 PR 不會觸發", () => { expect(flows.length).toBeGreaterThan(2); for (const [f, t] of flows) { for (const m of t.matchAll(/uses:\s*(\S+)/g)) expect(m[1], f).toMatch(/@[0-9a-f]{40}$/); expect(t, f).toMatch(/^permissions:/m); expect(t, f).not.toMatch(/pull_request|issue_comment|workflow_run/); } });
});

it("瀏覽器用的元件不帶進 zod（首頁少下載 30 KB）", () => {
  const seen = new Set<string>(), bad: string[] = [], walk = (f: string) => { if (seen.has(f)) return; seen.add(f); for (const m of fs.readFileSync(f, "utf8").matchAll(/^(?:import|export)\s+(?!type)([^;]*?)from\s+"([^"]+)"/gm)) { if (/^\{(\s*type [^,}]+,?)+\s*\}\s*$/.test(m[1]!)) continue; if (m[2] === "zod") bad.push(f); if (m[2]!.startsWith(".")) walk(path.resolve(path.dirname(f), m[2]!)); } };
  for (const f of ["MapPage", "ClosureMap", "CheckPage", "RouteMap", "EventsPage", "Nav"]) walk(path.resolve("src/components", f + ".tsx")); expect(seen.size).toBeGreaterThan(30); expect(bad).toEqual([]);
});
