// 封路草稿的寫入：新的才寫，使用者可能改過的不覆蓋。
import fs from "node:fs";
import path from "node:path";
import { draftSchema, type DraftFile } from "../../src/lib/draft.ts";

const key = (x: string) => /-((?:pbs|heo|nco|tdx|td|ntpw|nttraffic|tntraffic|ty[a-z]+|tccon|tcpolice|hlpolice|khtraffic|taitung|hsinchu|pingtung|miaoli|phpolice)-[0-9a-z]+)(?:\.json)?$/.exec(x)?.[1];
export const writeJson = (file: string, v: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v, null, 1) + "\n"); };
export const readJson = <T>(file: string): T | null => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : null);
export function keeper(root: string) {
  const files = (dir: string) => { const d = path.join(root, dir); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".json")).map((x) => path.join(d, x)) : []; };
  const drafts = files("drafts/closures"), handled = new Set([...files("closures"), ...files("rejected/closures")].map(key)), urls = new Set([...files("closures"), ...files("rejected/closures")].flatMap((x) => { const d = readJson<{ sources?: { url: string }[]; closure?: { sources: { url: string }[] } }>(x)!; return (d.sources ?? d.closure?.sources ?? []).map((s) => s.url); }).filter((u) => /[?&](?:s|dataserno|p0|id)=/.test(u))), out = { added: 0, kept: 0, updates: [] as { id: string; title: string }[] };
  return { out, all: <T>(dir: string) => files(dir).map((x) => readJson<T>(x)!), keep(d: DraftFile) {
    const k = key(d.closure.id)!, old = drafts.find((x) => key(x) === k);
    if (old) { out.kept++; if (readJson<DraftFile>(old)!.excerpt !== d.excerpt) out.updates.push({ id: path.basename(old, ".json"), title: d.closure.title }); return; }
    // 人工建立的編號不同，但來源就是這則公告
    if (handled.has(k) || (!d.closure.supersedes && urls.has(d.closure.sources[0]?.url ?? ""))) { out.kept++; return; }
    writeJson(path.join(root, "drafts/closures", d.closure.id.slice(0, 4), `${d.closure.id}.json`), draftSchema.parse(d)); out.added++;
  } };
}
