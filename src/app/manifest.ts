import type { MetadataRoute } from "next";
import { SITE_NAME } from "../lib/config.ts";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME}｜全台封路地圖`, short_name: SITE_NAME, description: "查某一天哪裡封路，自行車能不能過。", lang: "zh-Hant-TW", start_url: "/", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#0b5a6b",
    icons: [{ src: "/icons/192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
