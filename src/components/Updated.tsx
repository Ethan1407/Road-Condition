"use client";
import { useChecked } from "../lib/client.ts";
import { staleness } from "../lib/checked-client.ts";
import { isoDate, longDate } from "../lib/time.ts";
/** 收集停擺時在清單最上面提醒 */
export function Stale({ now }: { now: number }) {
  const at = useChecked(), s = at ? staleness(at, now) : null; if (!at || !s) return null; const when = longDate(isoDate(at));
  return s === "old" ? <p className="warn" role="alert"><b>資料可能不是最新。</b>已經超過 7 天沒有成功檢查公告（上次是 {when}），最近的封路可能沒有收錄，請直接查主管機關公告。</p>
    : <p className="notice-line" role="status">已經超過 48 小時沒有成功檢查公告（上次是 {when}），最近的封路可能沒有收錄。</p>;
}
/** 「最後檢查公告」和「最後更新資料」是兩件事，讀不到檢查時間就不寫 */
export function Updated({ updatedAt }: { updatedAt: string | null | undefined }) {
  const at = useChecked();
  return <p className="muted">{at && <>最後檢查公告：{longDate(isoDate(at))} {at.slice(11, 16)}<br /></>}{updatedAt && `最後更新資料：${longDate(isoDate(updatedAt))}`}</p>;
}
