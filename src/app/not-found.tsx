import Link from "next/link";
export default function NotFound() { return <div className="page"><h1>找不到這個頁面</h1><p>活動可能已移除，或網址有誤。</p><p><Link href="/events">看活動列表</Link>　<Link href="/">看封路地圖</Link></p></div>; }
