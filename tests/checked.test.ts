import { describe, expect, it } from "vitest";
import { checkedSource, readChecked } from "../src/lib/checked.ts";
import { staleness } from "../src/lib/checked-client.ts";
import { groupSources } from "../src/lib/source-groups.ts";
import { ms } from "../src/lib/time.ts";
const at = "2026-12-31T09:44:50+08:00", now = ms("2026-12-31T12:00:00+08:00"), s = (...ok: boolean[]) => ok.map((x) => ({ ok: x }));

describe("最後檢查公告", () => {
  it("用上次成功的時間；大部分來源失敗又沒有成功紀錄時不寫", () => {
    expect(readChecked({ at, sources: s(true, true, false) }, now)).toBe(at); expect(readChecked({ at, sources: s(false, true, false) }, now)).toBeNull();
    expect(readChecked({ at, okAt: "2026-12-28T09:00:00+08:00", sources: s(false) }, now)).toBe("2026-12-28T09:00:00+08:00");
  });
  it("停用的來源不算進過半", () => { const on = (ok: boolean, enabled: boolean) => ({ ok, enabled }); expect(readChecked({ at, sources: [on(true, true), on(false, true), on(true, false)] }, now)).toBeNull(); expect(readChecked({ at, sources: [on(true, true), on(false, false), on(false, false)] }, now)).toBe(at); });
  it("格式不對、沒有來源或時間在未來時不寫", () => { for (const x of [null, {}, { at: "昨天", sources: s(true) }, { at, sources: [] }, { at: "2027-01-05T00:00:00+08:00", sources: s(true) }]) expect(readChecked(x, now)).toBeNull(); });
  it("超過 48 小時提醒，超過 7 天警告", () => { const h = (n: number) => staleness(at, ms(at) + n * 3600_000); expect(h(48)).toBeNull(); expect(h(48.1)).toBe("late"); expect(h(168)).toBe("late"); expect(h(168.1)).toBe("old"); });
  it("10 分鐘內只讀一次，失敗後 1 分鐘再試", async () => {
    let t = now, n = 0, bad = false; const load = checkedSource(async () => { n++; if (bad) throw new Error("x"); return JSON.stringify({ at, sources: s(true) }); }, () => t);
    expect(await Promise.all([load(), load()])).toMatchObject([{ at }, { at }]); t += 9 * 60_000; await load(); expect(n).toBe(1);
    bad = true; t += 60_000; expect(await load()).toEqual({ at: null, reach: null }); t += 30_000; await load(); expect(n).toBe(2); bad = false; t += 30_000; expect(await load()).toMatchObject({ at }); expect(n).toBe(3);
  });
});
describe("來源合併", () => {
  const f = "2026-12-28T00:00:00+08:00", src = (name: string, url: string, fetchedAt = f) => ({ name, url, fetchedAt });
  it("同一個機關合併成一列，留最新的時間；法條和行事曆不列", () => {
    const r = groupSources([src("臺北市水利處", "https://heo.gov.taipei/a"), src("臺北市水利處（關閉疏散門）", "https://heo.gov.taipei/b", at), src("警廣即時路況（臺北臺）", "https://data.gov.tw/dataset/15221"), src("警廣即時路況（士林分局）", "https://data.gov.tw/dataset/15221"),
      src("道路交通管理處罰條例（第 3 條）", "https://law.moj.gov.tw/x"), src("自由時報（人事總處核定 2027 年辦公日曆表）", "https://news.ltn.com.tw/1"), src("某市警察局：公告", "https://www.police.example.gov.tw/1"), src("沒見過的網站：路線", "https://new.example.com/1")]);
    expect(r).toHaveLength(4); expect(r[0]).toMatchObject({ group: "gov" }); expect(r.find((x) => x.name.includes("水利"))).toMatchObject({ fetchedAt: at });
    expect(r.at(-1)).toEqual({ name: "沒見過的網站", group: "other", fetchedAt: f });
  });
});
