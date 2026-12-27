// 抓取公開網頁：先看 robots.txt、同站至少隔 3 秒、遇到拒絕或驗證就停。
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const USER_AGENT = "TaiwanRoadClosureMap/0.1 (non-profit; public event calendar)";
const GAP = 3000, CACHE = ".cache/collect", FRESH = 6 * 3600_000;
export class Refused extends Error {}
type Get = (url: string) => Promise<{ status: number; type: string; body: Buffer }>;
const realGet = (timeout: number): Get => async (url) => { const r = await fetch(url, { headers: { "user-agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(timeout) }); return { status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()) }; };

/** fetch 只會說「fetch failed」，真正的原因在 cause 裡 */
export const why = (e: unknown): string => { const x = e as Error & { cause?: { code?: string; message?: string } }; return [x.message, x.cause?.code ?? x.cause?.message].filter(Boolean).join("，").slice(0, 200); };
/** 找出適用本程式的規則；最長的規則優先，一樣長時允許優先 */
export function robotsAllow(text: string, target: string): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = []; let open = false;
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(#.*)?$/i.exec(raw); if (!m) continue; const k = m[1]!.toLowerCase(), v = m[2]!;
    if (k === "user-agent") { if (!open) groups.push({ agents: [], rules: [] }); groups.at(-1)!.agents.push(v.toLowerCase()); open = true; }
    else if (k === "allow" || k === "disallow") { open = false; if (v) groups.at(-1)?.rules.push([k === "allow", v]); }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && a && USER_AGENT.toLowerCase().startsWith(a))), use = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  let best: [boolean, string] | null = null;
  for (const r of use.flatMap((g) => g.rules)) { const re = new RegExp("^" + r[1].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")); if (re.test(target) && (!best || r[1].length > best[1].length || (r[1].length === best[1].length && r[0]))) best = r; }
  return best ? best[0] : true;
}

export class Fetcher {
  private robots = new Map<string, Promise<string>>(); private queue = new Map<string, Promise<unknown>>();
  private get: Get; private gap: number; private cache: string | null;
  constructor(o: { get?: Get; gap?: number; cache?: string | null; /** 毫秒，大檔案才需要加長 */ timeout?: number } = {}) { this.get = o.get ?? realGet(o.timeout ?? 40_000); this.gap = o.gap ?? GAP; this.cache = o.cache === undefined ? CACHE : o.cache; }
  /** 同一個網站排隊，不同網站可以同時抓 */
  private polite<T>(host: string, run: () => Promise<T>): Promise<T> {
    const prev = this.queue.get(host) ?? Promise.resolve(), next = prev.then(run, run);
    this.queue.set(host, next.then(() => 0, () => 0).then(() => new Promise((r) => setTimeout(r, this.gap)))); return next;
  }
  async bytes(url: string): Promise<Buffer> {
    const u = new URL(url), file = this.cache && path.join(this.cache, createHash("sha256").update(url).digest("hex").slice(0, 24));
    if (file && fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < FRESH) return fs.readFileSync(file);
    let rules = this.robots.get(u.origin);
    if (!rules) {
      const ask = () => this.polite(u.host, () => this.get(`${u.origin}/robots.txt`));
      rules = ask().catch(() => new Promise((s) => setTimeout(s, this.gap * 4)).then(ask)).catch((e: unknown) => { throw new Error(`連線失敗：${why(e)}`); }).then((r) => {
        if (r.status >= 500 || r.status === 429) throw new Refused(`讀不到 robots.txt（${r.status}），先不抓`);
        const t = r.body.toString("utf8"); return r.status === 200 && !/^\s*</.test(t) ? t : ""; // 404 或回網頁＝沒有設定規則
      });
      this.robots.set(u.origin, rules);
    }
    if (!robotsAllow(await rules, u.pathname + u.search)) throw new Refused("robots.txt 不允許");
    for (let tries = 0; ; tries++) {
      let r: Awaited<ReturnType<Get>> | null = null;
      try { r = await this.polite(u.host, () => this.get(url)); } catch (e) { if (tries >= 1) throw new Error(`連線失敗：${why(e)}`); }
      if (r && [401, 403, 407, 429].includes(r.status)) throw new Refused(`網站拒絕（${r.status}）`);
      if (r?.status === 200) {
        if (/text\/html/.test(r.type) && /_Incapsula_Resource|cf-challenge|g-recaptcha-response|Just a moment\.\.\./i.test(r.body.toString("latin1").slice(0, 20_000))) throw new Refused("出現機器人驗證");
        if (file) { fs.mkdirSync(this.cache!, { recursive: true }); fs.writeFileSync(file, r.body); } return r.body;
      }
      if (r && r.status < 500) throw new Error(`網站回應 ${r.status}`);
      if (tries >= 1) throw new Error(`網站回應 ${r?.status ?? "失敗"}`);
      await new Promise((s) => setTimeout(s, this.gap * 4));
    }
  }
  async text(url: string) { return (await this.bytes(url)).toString("utf8"); }
}

/** 從 zip 取出一個檔案 */
export async function unzip(b: Buffer, name: string): Promise<Buffer> {
  const { inflateRawSync } = await import("node:zlib"); let end = b.length - 22; while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--; if (end < 0) throw new Error("不是 zip 檔");
  for (let i = 0, at = b.readUInt32LE(end + 16); i < b.readUInt16LE(end + 10); i++) {
    const n = b.readUInt16LE(at + 28), file = b.toString("utf8", at + 46, at + 46 + n);
    if (file === name) { const h = b.readUInt32LE(at + 42), from = h + 30 + b.readUInt16LE(h + 26) + b.readUInt16LE(h + 28), data = b.subarray(from, from + b.readUInt32LE(at + 20)); return b.readUInt16LE(at + 10) === 0 ? data : inflateRawSync(data, { maxOutputLength: 200_000_000 }); }
    at += 46 + n + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  throw new Error(`zip 裡沒有 ${name}`);
}
