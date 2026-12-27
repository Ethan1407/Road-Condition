// npm run doors：下載臺北市門牌位置（約 125 MB，要幾分鐘），整理成 .cache/doors.json。只在資料要更新時由使用者執行，不進 git。
import fs from "node:fs";
import { parseDoors } from "./collect/doors.ts";
import { Fetcher } from "./collect/http.ts";

const URL = "https://data.taipei/api/dataset/b7c8e724-1e98-45ee-a0bd-f3840623ed97/resource/ce76ca0c-7f94-4935-ab47-1d2a41ca2abb/download"; // data.gov.tw 155472
console.log("下載中，約需 4 分鐘。"); const book = parseDoors(await new Fetcher({ timeout: 600_000 }).text(URL)), n = Object.values(book).reduce((s, m) => s + Object.keys(m).length, 0);
if (n < 200_000) throw new Error(`只讀到 ${n} 個門牌，可能格式變了，沒有更新`);
fs.writeFileSync(".cache/doors.json", JSON.stringify(book)); console.log(`完成：${Object.keys(book).length} 條路、${n} 個門牌`);
