import type { Metadata, Viewport } from "next";
import { SITE_NAME } from "../lib/config.ts";
import { publishedIndex } from "../lib/published.ts";
import { Nav } from "../components/Nav.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${SITE_NAME}｜雙北桃園`, template: `%s｜${SITE_NAME}` },
  description: "查詢臺北、新北、桃園某一天的封路，以及全台自行車、路跑、鐵人賽事。",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body>
        <a className="skip" href="#main">跳到主要內容</a>
        <Nav />
        {publishedIndex().drafts && <p className="preview">本機預覽：包含尚未審核的草稿，不能當作正式資料</p>}
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
