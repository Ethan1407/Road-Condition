import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
const config = [{ ignores: [".cache/**", ".next/**", ".next-*/**", "test-results-review/**", "public/**", "docs/**", "next-env.d.ts", "test-results/**", "playwright-report/**"] }, ...next, ...ts];
export default config;
