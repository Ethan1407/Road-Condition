"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "../lib/config.ts";
import { Logo } from "./Logo.tsx";
import { ThemePicker } from "./ThemePicker.tsx";
const TABS = [["/", "地圖"], ["/check", "路線檢查"], ["/events", "活動"], ["/about", "關於"]] as const;
// 審核工具只在本機開發模式存在，正式建置會把這個連結移除
const LOCAL = process.env.NODE_ENV === "development" ? ([["/review", "審核"]] as const) : [];
export function Nav() {
  const path = usePathname();
  return <>
    {/* 手機的主選單在畫面下方，所以上面另外放網站名稱。地圖頁自己有 */}
    {path !== "/" && <nav className="brand-nav" aria-label="網站首頁"><Link href="/" prefetch={false} className="brand-bar"><Logo size={24} />{SITE_NAME}</Link></nav>}
    <header className="top">
      <Link href="/" prefetch={false} className="brand"><Logo />{SITE_NAME}</Link>
      <nav aria-label="主要分頁">
        {[...TABS, ...LOCAL].map(([href, label]) => {
          const current = (href === "/" ? path === "/" : path.startsWith(href)) ? "page" as const : undefined;
          // 路線檢查要整頁重新載入，才會套用那一頁較嚴的安全標頭
          return href === "/check" ? <a key={href} href={href} aria-current={current}>{label}</a> : <Link key={href} href={href} prefetch={false} aria-current={current} data-local={href === "/review" || undefined}>{label}</Link>;
        })}
      </nav>
      <ThemePicker />
    </header>
  </>;
}
