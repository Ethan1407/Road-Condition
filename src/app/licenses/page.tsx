import type { Metadata } from "next";
import { pageMeta } from "../../lib/meta.ts";
export const metadata: Metadata = pageMeta("授權", "地圖、政府開放資料和網站程式使用的授權與來源標示。", "/licenses");
const A = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
const GOV = [
  ["內政部警政署警察廣播電臺", "警廣即時路況", "https://data.gov.tw/dataset/15221"],
  ["交通部觀光署", "活動 - 觀光資訊資料庫", "https://data.gov.tw/dataset/7778"],
  ["臺北市政府工務局水利工程處", "臺北市自行車道(河濱)", "https://data.gov.tw/dataset/143892"],
  ["臺北市政府工務局水利工程處", "臺北市疏散門資訊", "https://data.gov.tw/dataset/143891"],
  ["臺北市政府工務局水利工程處", "臺北市自行車可通行之橋樑", "https://data.gov.tw/dataset/144066"],
  ["臺北市政府體育局", "臺北市政府體育局所轄河濱及市區公園運動場地位置表", "https://data.gov.tw/dataset/166850"],
] as const;
export default function Page() {
  return (
    <div className="page prose">
      <h1>授權</h1>
      <h2>地圖資料</h2>
      <ul>
        <li>道路、封路線的線形、省道里程和大部分地名：© <A href="https://www.openstreetmap.org/copyright">OpenStreetMap 貢獻者</A>，採 <A href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</A>。</li>
        <li>取得方式：<A href="https://overturemaps.org/">Overture Maps Foundation</A> 提供的整批檔案。部分地名來自 Overture 的地點資料（Meta、Microsoft、Foursquare、AllThePlaces 等），依來源採 <A href="https://cdla.dev/permissive-2-0/">CDLA Permissive 2.0</A>、<A href="https://www.apache.org/licenses/LICENSE-2.0">Apache 2.0</A> 或 CC0，已篩選並改成網站的格式。</li>
        <li>底圖：<A href="https://openfreemap.org/">OpenFreeMap</A>，© <A href="https://www.openmaptiles.org/">OpenMapTiles</A>，資料來自 OpenStreetMap。</li>
        <li>縣市和鄉鎮界線：內政部國土測繪中心開放資料，由 <A href="https://github.com/dkaoster/taiwan-atlas">taiwan-atlas</A>（MIT）整理。</li>
      </ul>
      <h2 id="gov">政府開放資料</h2>
      <ul>{GOV.map(([who, name, url]) => <li key={url}>{who} 2026 年 <A href={url}>{name}</A></li>)}</ul>
      <p>此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。政府資料開放授權條款：<A href="https://data.gov.tw/license">https://data.gov.tw/license</A></p>
      <ul>
        <li>省道即時封閉：交通部公路局發布，取自國家災害防救科技中心<A href="https://alerts.ncdr.nat.gov.tw/">民生示警公開資料平台</A>。</li>
        <li>各機關網站的公告：只整理日期、地點和路段，並附上原公告連結。各機關的網站資料開放宣告另外記在<A href="https://github.com/Ethan1407/Road-Condition/blob/main/docs/sources.md">來源查證紀錄</A>。</li>
      </ul>
      <h2>重複使用這裡的資料</h2>
      <p>封路路線和地名含有 OpenStreetMap 的衍生資料，再利用時要依 ODbL 標示來源，並用相同方式分享。完整說明見<A href="https://github.com/Ethan1407/Road-Condition/blob/main/DATA-LICENSE.md">資料授權說明</A>。活動名稱和商標屬於各自的所有人。</p>
      <h2>這個網站的程式碼</h2>
      <p>程式碼公開在 <A href="https://github.com/Ethan1407/Road-Condition">GitHub</A>，採 <A href="https://github.com/Ethan1407/Road-Condition/blob/main/LICENSE">MIT 授權</A>。這只管程式碼，不包含上面列出的資料。</p>
      <h2>網站使用的程式</h2>
      <p>網站用到 MapLibre GL JS、Next.js、React、Turf、saxes 和 zod 等開放原始碼程式。<a href="/licenses.txt">看每個程式的授權全文</a></p>
    </div>
  );
}
