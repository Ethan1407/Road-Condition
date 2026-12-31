"use client";
import { useChecked } from "../lib/client.ts";
import { isStale } from "../lib/checked-client.ts";
import { isoDate, longDate } from "../lib/time.ts";
/** 「最後檢查公告」和「最後更新資料」是兩件事，讀不到檢查時間就不寫 */
export function Updated({ updatedAt, now }: { updatedAt: string | null | undefined; now: number }) {
  const at = useChecked();
  return <>
    {at && isStale(at, now) && <p className="warn" role="status">已經超過 48 小時沒有成功檢查公告，最近的封路可能沒有收錄。</p>}
    <p className="muted">{at && <>最後檢查公告：{longDate(isoDate(at))} {at.slice(11, 16)}<br /></>}{updatedAt && `最後更新資料：${longDate(isoDate(updatedAt))}`}</p>
  </>;
}
