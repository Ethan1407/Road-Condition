/** 排程每天都會叫一次：最近的週一晚上 10 點之後還沒送成功過，才要送 */
export function radioDue(pushedAt: string | undefined, now: number): boolean { const week = 7 * 86_400_000, first = Date.parse("2026-12-28T22:00:00+08:00"), monday = first + Math.floor((now - first) / week) * week; return !pushedAt || Date.parse(pushedAt) < monday; }
/** scripts/publish-radio.ts 每次執行後留下的紀錄 */
export type RadioState = { pushedAt?: string; last: string; message: string; /** 最近一次失敗，成功後仍保留 */ failedAt?: string; error?: string };
export const nextState = (before: RadioState | null, ok: boolean, message: string, at: string): RadioState => ({ pushedAt: ok ? at : before?.pushedAt, last: at, message, ...(ok ? { failedAt: before?.failedAt, error: before?.error } : { failedAt: at, error: message }) });
const when = (t: string, now: number) => { const m = Math.max(0, Math.round((now - Date.parse(t)) / 60_000)); return `${t.slice(0, 16).replace("T", " ")}（${m < 60 ? `${m} 分鐘前` : m < 2880 ? `${Math.round(m / 60)} 小時前` : `${Math.round(m / 1440)} 天前`}）`; };
/** 地方公告每天送一次 */
export function noticeLines(s: RadioState | null, installed: boolean | null, now: number): string[] {
  const late = !s?.pushedAt || now - Date.parse(s.pushedAt) > 2 * 86_400_000;
  return ["", "地方公告（每天晚上 10 點）", `上次成功：${s?.pushedAt ? when(s.pushedAt, now) : "還沒有成功過"}`, `上次錯誤：${s?.failedAt ? `${when(s.failedAt, now)}　${s.error ?? ""}` : "沒有"}`,
    !late ? "目前正常。" : installed === false ? "接下來：執行 npm run live:install 安裝。" : "接下來：執行 npm run live:notices 手動送一次。如果是以前安裝的排程，要再執行一次 npm run live:install 才會包含這一項。"];
}
export function statusLines(s: RadioState | null, installed: boolean | null, now: number): string[] {
  const out = [`定時工作：${installed === null ? "這台電腦查不到，可能不是 Windows" : installed ? "已安裝" : "還沒安裝"}`, "", "警廣通報（每週一晚上 10 點，沒成功就隔天再試）"];
  out.push(`上次成功：${s?.pushedAt ? when(s.pushedAt, now) : "還沒有成功過"}`, `上次錯誤：${s?.failedAt ? `${when(s.failedAt, now)}　${s.error ?? ""}` : "沒有"}`);
  const age = s?.pushedAt ? now - Date.parse(s.pushedAt) : Infinity, fresh = age < 8 * 86_400_000;
  if (installed === false) out.push("接下來：執行 npm run live:install 安裝，再執行 npm run live:once 立刻送一次。");
  else if (installed && !fresh) out.push(`接下來：${s?.failedAt && (!s.pushedAt || s.failedAt > s.pushedAt) ? "照上面的錯誤訊息處理後，" : "電腦睡眠或登出時不會執行。"}執行 npm run live:once 手動送一次。`);
  else if (fresh) out.push(age < 3 * 3600_000 ? "目前正常，網站看得到警廣通報。" : "排程正常。網站只顯示 3 小時內的通報，所以現在看不到；要更新就執行 npm run live:once。");
  return out;
}
