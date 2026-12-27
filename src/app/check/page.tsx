import type { Metadata } from "next";
import { CheckPage } from "../../components/CheckPage.tsx";
export const metadata: Metadata = { title: "路線檢查", description: "用 GPX 檢查路線會在第幾公里、幾點遇到封路。檔案只在瀏覽器裡處理。" };
export default function Page() { return <CheckPage />; }
