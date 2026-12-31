import type { Metadata } from "next";
import { CheckPage } from "../../components/CheckPage.tsx";
import { pageMeta } from "../../lib/meta.ts";
export const metadata: Metadata = pageMeta("路線檢查", "用 GPX 檢查路線會在第幾公里、幾點遇到封路，並比較哪個時間出發影響最少。檔案只在瀏覽器裡處理。", "/check");
export default function Page() { return <CheckPage />; }
