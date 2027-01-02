// 建置時執行：把網站用到的套件和授權全文寫成 public/licenses.txt
import fs from "node:fs";
type Lock = { packages: Record<string, { version?: string; license?: string; dependencies?: Record<string, string> }> };
const lock = (JSON.parse(fs.readFileSync("package-lock.json", "utf8")) as Lock).packages, found = new Set<string>();
function walk(name: string, from: string): void {
  for (let at = from; ; at = at.replace(/\/?node_modules\/(@[^/]+\/)?[^/]+$/, "")) {
    const key = `${at ? `${at}/` : ""}node_modules/${name}`;
    if (lock[key]) { if (found.has(key)) return; found.add(key); for (const d of Object.keys(lock[key].dependencies ?? {})) walk(d, key); return; }
    if (!at) return;
  }
}
for (const d of Object.keys(lock[""]!.dependencies ?? {})) walk(d, "");
// 只收會送到瀏覽器或產生網頁的套件；@types 只有型別
const parts = [...found].filter((k) => !/node_modules\/@types\//.test(k) && fs.existsSync(k)).sort().map((k) => {
  const pkg = JSON.parse(fs.readFileSync(`${k}/package.json`, "utf8")) as { author?: string | { name: string }; homepage?: string }, file = fs.readdirSync(k).find((f) => /^(licen[cs]e|copying)/i.test(f)), author = typeof pkg.author === "string" ? pkg.author : pkg.author?.name;
  return `${k.replace(/^.*node_modules\//, "")} ${lock[k]!.version}\n授權：${lock[k]!.license ?? "見內文"}\n\n${file ? fs.readFileSync(`${k}/${file}`, "utf8").trim() : `套件沒有附授權檔。作者：${author?.replace(/\s*<[^>]*>/, "") ?? "未註明"}。${pkg.homepage ?? ""}`}`;
});
if (parts.length < 20) throw new Error(`只找到 ${parts.length} 個套件`);
const atlas = fs.readFileSync("scripts/taiwan-atlas-license.txt", "utf8").trim();
fs.mkdirSync("public", { recursive: true });
fs.writeFileSync("public/licenses.txt", "\uFEFF" + ["避封港使用的開放原始碼程式與授權全文", ...parts, `taiwan-atlas（縣市和鄉鎮界線）\n授權：MIT\n\n${atlas}`].join(`\n\n${"=".repeat(72)}\n\n`) + "\n");
console.log(`授權：${parts.length + 1} 個`);
