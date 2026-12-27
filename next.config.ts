import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const config = (phase: string): NextConfig => ({
  // 練習模式用自己的資料夾，才能和 npm run dev 同時開
  ...(process.env.PRACTICE_DIST && phase === PHASE_DEVELOPMENT_SERVER ? { distDir: process.env.PRACTICE_DIST } : {}),
  reactStrictMode: true, turbopack: { root: import.meta.dirname }, outputFileTracingRoot: import.meta.dirname, poweredByHeader: false, agentRules: false,
  // page.dev.tsx 和 route.dev.ts 只有開發模式認得，所以 /review 和它的寫檔 API 在正式建置裡不存在
  pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.tsx", "dev.ts", "tsx", "ts"] : ["tsx", "ts"],
});
export default config;
