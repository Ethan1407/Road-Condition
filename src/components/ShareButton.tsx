"use client";
import { useState } from "react";
import { SITE_NAME } from "../lib/config.ts";
/** 有系統分享就用系統分享，沒有就複製。text 和 path 只能是使用者看得到的內容 */
export function ShareButton({ title, path, text, label = "分享", className = "button second" }: { title: string; /** 站內網址；沒給就只分享文字 */ path?: string; text?: string; label?: string; className?: string }) {
  const [note, setNote] = useState("");
  const share = async () => {
    const url = path && new URL(path, window.location.origin).href, data = { title: `${title}｜${SITE_NAME}`, ...(text ? { text } : {}), ...(url ? { url } : {}) };
    if (typeof navigator.share === "function") { try { await navigator.share(data); return; } catch (e) { if ((e as Error).name === "AbortError") return; } } // 使用者自己取消
    try { await navigator.clipboard.writeText([text, url].filter(Boolean).join("\n")); setNote("已複製"); } catch { setNote("無法複製，請改用瀏覽器的分享功能"); }
    setTimeout(() => setNote(""), 4000);
  };
  return <span className="share"><button type="button" className={className} onClick={() => void share()}>{label}</button><span role="status">{note}</span></span>;
}
