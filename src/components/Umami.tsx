"use client";
import { useEffect } from "react";
import { SITE_HOST, UMAMI_ORIGIN, UMAMI_WEBSITE_ID } from "../lib/config.ts";
import { NO_STATS, saved } from "../lib/saved.ts";
/** 統計瀏覽次數。只在正式網站載入；路線檢查頁不載入（那一頁的安全標頭也會擋），從那頁走到別頁也不補載。 */
export function Umami() {
  useEffect(() => {
    const onCheck = () => location.pathname.startsWith("/check");
    if (!UMAMI_WEBSITE_ID || location.hostname !== SITE_HOST || onCheck() || saved.get(NO_STATS) || document.querySelector("script[data-website-id]")) return;
    Object.assign(window, { umamiBeforeSend: (_: string, payload: unknown) => (onCheck() ? null : payload) });
    const s = document.createElement("script");
    s.src = `${UMAMI_ORIGIN}/script.js`; s.async = true;
    // 網址參數有使用者選的日期和活動，不送出
    Object.assign(s.dataset, { websiteId: UMAMI_WEBSITE_ID, excludeSearch: "true", excludeHash: "true", doNotTrack: "true", beforeSend: "umamiBeforeSend" });
    document.head.append(s);
  }, []);
  return null;
}
