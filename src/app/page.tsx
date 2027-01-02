import type { Metadata } from "next";
import { Suspense } from "react";
import { MapPage, MapSkeleton } from "../components/MapPage.tsx";
import { firstClosures } from "../lib/published.ts";
// 選了日期、縣市或某一筆的網址，都算同一頁
export const metadata: Metadata = { alternates: { canonical: "/" } };
/** 未來半年的前幾筆封路直接放進頁面，手機不用等資料下載完才看到。從建置當下算起，完整清單仍由瀏覽器依當天日期載入。
 * 半年的封路在合併檔 soon.json，頁首就開始抓（early.ts） */
export default function Page() {
  const first = firstClosures();
  return <Suspense fallback={<MapSkeleton first={first} />}><MapPage first={first} /></Suspense>;
}
