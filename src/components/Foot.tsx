"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { reportLinks, type About } from "../lib/report.ts";
import { isoDate, longDate } from "../lib/time.ts";
const out = { target: "_blank", rel: "noopener noreferrer" };
/** 每頁都有的小連結。地圖頁放在清單底部 */
export const FootLinks = () => <p className="foot-links"><Link href="/privacy" prefetch={false}>隱私</Link><Link href="/terms" prefetch={false}>聲明</Link><Link href="/changes" prefetch={false}>更正紀錄</Link><Link href="/licenses" prefetch={false}>授權</Link><a href={reportLinks()[0]!.href} {...out}>回報錯誤</a></p>;
/** 一般頁面的頁尾；地圖頁和路線檢查結果自己放 */
export function SiteFoot({ updatedAt }: { updatedAt: string | null }) {
  const path = usePathname(); if (path === "/" || path.startsWith("/review")) return null;
  return <footer className="site-foot"><p className="muted">{updatedAt && `資料更新：${longDate(isoDate(updatedAt))}。`}非官方網站，出發前請以公告和現場為準。</p><FootLinks /></footer>;
}
/** 這一筆有誤時，自動帶入標題、編號和網址 */
export function ReportThis({ about }: { about: About }) {
  const [first, ...rest] = reportLinks(about);
  return <p className="links report"><a href={first!.href} {...out}>回報這筆有誤{first!.kind === "github" && "（要有 GitHub 帳號）"}</a>{rest.map((l) => <a key={l.kind} href={l.href} {...out}>{l.text}</a>)}</p>;
}
