import { Suspense } from "react";
import { MapPage, MapSkeleton } from "../components/MapPage.tsx";
import { firstClosures } from "../lib/published.ts";
/** 未來半年的前幾筆封路直接放進頁面，手機不用等資料下載完才看到。從建置當下算起，完整清單仍由瀏覽器依當天日期載入。
 * 不預載各月份的資料檔：實測會和程式搶頻寬，畫面反而更晚出現 */
export default function Page() {
  const first = firstClosures();
  return <Suspense fallback={<MapSkeleton first={first} />}><MapPage first={first} /></Suspense>;
}
