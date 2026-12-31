"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { isoDate, longDate, toIso } from "../lib/time.ts";
const watch = (cb: () => void) => { for (const e of ["online", "offline"]) window.addEventListener(e, cb); return () => { for (const e of ["online", "offline"]) window.removeEventListener(e, cb); }; };
/** 註冊 service worker；離線時說明看到的是什麼時候的資料 */
export function Pwa() {
  const online = useSyncExternalStore(watch, () => navigator.onLine, () => true), [at, setAt] = useState<string | null>(null);
  useEffect(() => { if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => { /* 不能安裝也不影響使用 */ }); }, []);
  useEffect(() => {
    if (online || !("caches" in window)) return;
    void caches.match("/data/index.json").then((r) => { const d = r && Date.parse(r.headers.get("date") ?? ""); setAt(d ? toIso(d) : null); }, () => setAt(null));
  }, [online]);
  return online ? null : <p className="offline" role="status">目前離線，{at ? `顯示的是 ${longDate(isoDate(at))} ${at.slice(11, 16)} 的資料` : "只能看之前開過的內容"}。</p>;
}
