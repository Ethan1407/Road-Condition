// 每天檢查正式網站用的判斷。抓網頁在 scripts/check-site.ts。
export type Got = { status: number; body: string; error?: string };
export type Site = { home: Got; live: Got; index: Got; soon: Got; status: Got };
const HOUR = 3600_000, MAX_AGE = 48 * HOUR;
const json = (g: Got): Record<string, unknown> | null => { try { const v: unknown = JSON.parse(g.body); return v && typeof v === "object" ? (v as Record<string, unknown>) : null; } catch { return null; } };
/** 列出網站的問題，沒有問題就是空的 */
export function problems(s: Site, now: number): string[] {
  const out: string[] = [], check = (name: string, g: Got, test: (g: Got) => string | null) => { const bad = g.status === 0 ? `連不上（${g.error ?? "沒有回應"}）` : g.status !== 200 ? `HTTP ${g.status}` : test(g); if (bad) out.push(`${name}：${bad}`); };
  const SHAPE = "內容不是預期的格式";
  check("首頁", s.home, (g) => (g.body.includes("避封港") && g.body.includes("今天和未來 7 天") ? null : "看不到網站名稱或封路清單"));
  check("即時狀況", s.live, (g) => { const v = json(g), ok = (x: unknown) => typeof (x as { state?: unknown } | undefined)?.state === "string"; return v && ok(v.roads) && ok(v.radio) ? null : SHAPE; }); // 來源暫時讀不到時網站會照實寫，不算壞掉
  check("資料清單", s.index, (g) => { const v = json(g); if (!v) return SHAPE; return Object.keys((v.regions as object | undefined) ?? {}).length && Array.isArray(v.eventMonths) && v.eventMonths.length ? null : "沒有任何封路或活動"; });
  check("封路資料", s.soon, (g) => { const v = json(g); return !Array.isArray(v) ? SHAPE : v.length ? null : "一筆都沒有"; });
  check("最後檢查公告", s.status, (g) => { const v = json(g); if (!v) return SHAPE; const t = Date.parse(String(v.at ?? "")); return Number.isNaN(t) ? "沒有時間" : t > now + HOUR ? "時間在未來" : now - t > MAX_AGE ? `超過 48 小時沒有更新（${String(v.at)}）` : null; });
  return out;
}
