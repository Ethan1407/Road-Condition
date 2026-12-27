"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "../lib/config.ts";
const TABS = [["/", "地圖"], ["/check", "路線檢查"], ["/events", "活動"], ["/about", "關於"]] as const;
export function Nav() {
  const path = usePathname();
  return (
    <header className="top">
      <Link href="/" className="brand">{SITE_NAME}</Link>
      <nav aria-label="主要分頁">
        {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{label}</Link>)}
      </nav>
    </header>
  );
}
