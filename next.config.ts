import type { NextConfig } from "next";
const config: NextConfig = { reactStrictMode: true, turbopack: { root: import.meta.dirname }, outputFileTracingRoot: import.meta.dirname, poweredByHeader: false, agentRules: false };
export default config;
