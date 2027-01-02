import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { UMAMI_ORIGIN, UMAMI_WEBSITE_ID } from "./src/lib/config.ts";

// connect-src 只開放自己和底圖：就算程式出錯，GPX 也送不到別的地方
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://tiles.openfreemap.org", "font-src 'self'", "connect-src 'self' https://tiles.openfreemap.org", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
// 其他頁可以連到瀏覽統計；路線檢查頁維持原樣
const CSP_STATS = UMAMI_WEBSITE_ID ? CSP.replace("script-src 'self'", `script-src 'self' ${UMAMI_ORIGIN}`).replace("connect-src 'self'", `connect-src 'self' ${UMAMI_ORIGIN}`) : CSP;
const headers = (csp: string) => [["Content-Security-Policy", csp], ["X-Content-Type-Options", "nosniff"], ["Referrer-Policy", "strict-origin-when-cross-origin"], ["Permissions-Policy", "camera=(), microphone=(), geolocation=(self)"]].map(([key, value]) => ({ key: key!, value: value! }));

// 預設每次都會重新詢問伺服器，很快就用掉免費的請求次數。封路資料最多晚 5 分鐘更新
const CACHE = [["/data/:path*", "300"], ["/places/:path*", "86400"], ["/icon.svg", "86400"], ["/icons/:path*", "86400"], ["/og.png", "86400"], ["/maplibre/:path*", "31536000, immutable"]];

const config = (phase: string): NextConfig => ({
  // 練習模式用自己的資料夾，才能和 npm run dev 同時開
  ...(process.env.PRACTICE_DIST && phase === PHASE_DEVELOPMENT_SERVER ? { distDir: process.env.PRACTICE_DIST } : {}),
  reactStrictMode: true, turbopack: { root: import.meta.dirname }, outputFileTracingRoot: import.meta.dirname, poweredByHeader: false, agentRules: false,
  ...(phase === PHASE_DEVELOPMENT_SERVER ? {} : { headers: async () => [{ source: "/(.*)", headers: headers(CSP_STATS) }, { source: "/check", headers: headers(CSP) }, ...CACHE.map(([source, age]) => ({ source: source!, headers: [{ key: "Cache-Control", value: `public, max-age=${age}` }] }))] }),
  // page.dev.tsx 和 route.dev.ts 只有開發模式認得，所以 /review 和它的寫檔 API 在正式建置裡不存在
  pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.tsx", "dev.ts", "tsx", "ts"] : ["tsx", "ts"],
});
export default config;
