// npm run unverified：把符合條件、快開始卻還沒審核的政府公告放進 data/unverified/，並移除已核准或已退回的。
import { syncUnverified } from "../src/lib/unverified.ts";
const r = syncUnverified(process.env.REVIEW_ROOT ?? "data", Date.now());
console.log(`未確認公告：公開或更新 ${r.published.length} 筆、移除 ${r.removed.length} 筆`, [...r.published, ...r.removed.map((x) => `（移除）${x}`)].join("\n"));
