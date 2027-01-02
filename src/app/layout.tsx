import type { Metadata, Viewport } from "next";
import { OPEN_GRAPH, SITE_NAME, SITE_URL } from "../lib/config.ts";
import { EARLY_SCRIPT } from "../lib/early.ts";
import { publishedIndex } from "../lib/published.ts";
import { rideCss } from "../lib/ride.ts";
import { THEME_SCRIPT } from "../lib/theme-script.ts";
import { ReachProvider } from "../components/Coverage.tsx";
import { SiteFoot } from "../components/Foot.tsx";
import { Nav } from "../components/Nav.tsx";
import { Pwa } from "../components/Pwa.tsx";
import { Umami } from "../components/Umami.tsx";
import "./globals.css";

const title = `${SITE_NAME}｜全台封路地圖`, description = "查某一天全台哪裡封路、自行車能不能過，以及自行車、路跑、鐵人賽事。";
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL), title: { default: title, template: `%s｜${SITE_NAME}` }, description, applicationName: SITE_NAME,
  openGraph: { ...OPEN_GRAPH, title, description, url: "/" }, twitter: { card: "summary_large_image" }, appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `${THEME_SCRIPT};${EARLY_SCRIPT}` }} /><style dangerouslySetInnerHTML={{ __html: rideCss() }} /></head>
      <body>
        <a className="skip" href="#main">跳到主要內容</a>
        <Nav />
        <Umami />
        <Pwa />
        {process.env.NEXT_PUBLIC_PRACTICE ? <p className="preview">練習模式：資料是程式自動產生的，可以隨意審核，不會影響真正的資料</p> : publishedIndex().drafts && <p className="preview">本機預覽：包含尚未審核的草稿，不能當作正式資料</p>}
        <ReachProvider built={publishedIndex().reach}><main id="main">{children}</main></ReachProvider>
        <SiteFoot updatedAt={publishedIndex().updatedAt} />
      </body>
    </html>
  );
}
