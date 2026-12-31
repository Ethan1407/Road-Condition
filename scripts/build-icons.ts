// npm run icons：用標誌產生手機圖示和社群預覽圖，結果進 git。改了標誌才需要重跑。
// 不放進網站建置：Vercel 的主機沒有中文字型，預覽圖的字會變成方塊。sharp 由 next 一起安裝。
import fs from "node:fs";
import sharp from "sharp";
const MARK = (path: string) => `<g fill="none" stroke-linecap="round">${path}</g>`;
const LINES = `<path d="M14 25v7a18 18 0 0 0 36 0v-7" stroke="#fff" stroke-width="7"/><path d="M32 12v5M32 25v5M32 38v1" stroke="#ffb37a" stroke-width="5"/>`;
const icon = (radius: number, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#0b5a6b"/><g transform="translate(${32 - 32 * scale} ${32 - 32 * scale}) scale(${scale})">${MARK(LINES)}</g></svg>`;
const png = (svg: string, size: number, out: string) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
const FONT = `font-family="Microsoft JhengHei, PingFang TC, Noto Sans TC, sans-serif"`;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#eef3f4"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="26"><path d="M760-20 820 170 1010 260 1060 460 1230 560M640 660 760 470 1060 460M820 170 1230 60M700 330 1010 260"/></g><path d="M820 170 1010 260 1060 460" stroke="#fff" stroke-width="40"/><path d="M820 170 1010 260 1060 460" stroke="#c62828" stroke-width="22"/><path d="M760 470 1000 462" stroke="#fff" stroke-width="40"/><path d="M760 470 1000 462" stroke="#d9730d" stroke-width="26"/><path d="M760 470 1000 462" stroke="#fff" stroke-width="8"/></g>
<g transform="translate(90 150) scale(2.2)"><rect width="64" height="64" rx="14" fill="#0b5a6b"/>${MARK(LINES)}</g>
<text x="90" y="410" ${FONT} font-weight="700" font-size="112" fill="#17242d">避封港</text><text x="94" y="480" ${FONT} font-size="42" fill="#42545f">全台封路地圖　騎車出門前先看</text></svg>`;
fs.mkdirSync("public/icons", { recursive: true });
await Promise.all([png(icon(14), 192, "public/icons/192.png"), png(icon(14), 512, "public/icons/512.png"), png(icon(0, 0.72), 512, "public/icons/maskable-512.png"), png(icon(0, 0.86), 180, "src/app/apple-icon.png"), sharp(Buffer.from(og)).png({ compressionLevel: 9, palette: true }).toFile("public/og.png")]);
