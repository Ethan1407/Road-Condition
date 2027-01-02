import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "找不到這個頁面", robots: { index: false } };
export default function NotFound() {
  return <div className="page"><h1>找不到這個頁面</h1><p>網址可能打錯了，或這個頁面已經移走。可以從這裡繼續：</p>
    <ul className="ways"><li><Link prefetch={false} href="/">看封路地圖</Link><small>查某一天哪裡封路</small></li><li><Link prefetch={false} href="/events">看活動行事曆</Link><small>自行車、路跑、鐵人賽事</small></li><li><a href="/check">檢查我的路線</a><small>選 GPX 檔，看會不會遇到封路</small></li></ul></div>;
}
