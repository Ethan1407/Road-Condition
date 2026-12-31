import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { UMAMI_WEBSITE_ID } from "./src/lib/config.ts";

// connect-src 只開放自己和底圖：就算程式出錯，GPX 也送不到別的地方
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://tiles.openfreemap.org", "font-src 'self'", "connect-src 'self' https://tiles.openfreemap.org", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
// 其他頁可以連到瀏覽統計；路線檢查頁維持原樣
const CSP_STATS = UMAMI_WEBSITE_ID ? CSP.replace("script-src 'self'", "script-src 'self' https://cloud.umami.is").replace("connect-src 'self'", "connect-src 'self' https://cloud.umami.is https://gateway.umami.is") : CSP;
const headers = (csp: string) => [["Content-Security-Policy", csp], ["X-Content-Type-Options", "nosniff"], ["Referrer-Policy", "strict-origin-when-cross-origin"], ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"]].map(([key, value]) => ({ key: key!, value: value! }));

const config = (phase: string): NextConfig => ({
  // 練習模式用自己的資料夾，才能和 npm run dev 同時開
  ...(process.env.PRACTICE_DIST && phase === PHASE_DEVELOPMENT_SERVER ? { distDir: process.env.PRACTICE_DIST } : {}),
  reactStrictMode: true, turbopack: { root: import.meta.dirname }, outputFileTracingRoot: import.meta.dirname, poweredByHeader: false, agentRules: false,
  ...(phase === PHASE_DEVELOPMENT_SERVER ? {} : { headers: async () => [{ source: "/(.*)", headers: headers(CSP_STATS) }, { source: "/check", headers: headers(CSP) }] }),
  // page.dev.tsx 和 route.dev.ts 只有開發模式認得，所以 /review 和它的寫檔 API 在正式建置裡不存在
  pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.tsx", "dev.ts", "tsx", "ts"] : ["tsx", "ts"],
});
export default config;
