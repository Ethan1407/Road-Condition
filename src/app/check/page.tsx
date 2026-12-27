import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "路線檢查" };
export default function Page() { return <div className="page"><h1>路線檢查</h1><p>用 GPX 檢查路線會不會遇到封路，這個功能還沒開放。</p><p>現在可以先到<Link href="/">地圖</Link>選日期，查看當天的封路。</p></div>; }
