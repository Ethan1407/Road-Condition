// TDX 的連線：每次執行取得一次通行碼，之後只查資料。通行碼和金鑰不寫進檔案、不印出來。
import { USER_AGENT } from "./http.ts";
import { TDX } from "./tdx.ts";

/** 錯誤訊息只放狀態碼，不放網站回應，避免帶出金鑰 */
async function call(url: string, init: RequestInit): Promise<unknown> { const r = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(40_000) }); if (!r.ok) throw new Error([400, 401, 403].includes(r.status) ? `TDX 拒絕（${r.status}），請確認金鑰` : r.status === 429 ? "TDX 說用量超過限制（429）" : `TDX 回應 ${r.status}`); return r.json(); }
export function tdxClient(id: string, secret: string, onCall: () => void) {
  let token: Promise<string> | null = null;
  const login = async () => { const t = ((await call(`${TDX}/auth/realms/TDXConnect/protocol/openid-connect/token`, { method: "POST", headers: { "user-agent": USER_AGENT, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }) })) as { access_token?: string }).access_token; if (!t) throw new Error("TDX 沒有給通行碼"); return t; };
  return async (path: string): Promise<unknown> => { const t = await (token ??= login()); onCall(); return call(`${TDX}/api/basic/v1/Traffic/RoadEvent/${path}?%24format=JSON`, { headers: { "user-agent": USER_AGENT, authorization: `Bearer ${t}`, accept: "application/json" } }); };
}
