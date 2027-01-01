import type { Metadata } from "next";
import { CATEGORY, unfinished } from "../../lib/closures.ts";
import { EVENT_INFO_URL, HISTORY_START, REPORT_URL, UMAMI_WEBSITE_ID } from "../../lib/config.ts";
import { completeness, FIELDS, type Field } from "../../lib/missing.ts";
import { allClosures, publishedEvents, publishedIndex } from "../../lib/published.ts";
import { COUNTIES, REGION_NAMES, REGION_TEXT, REGIONS } from "../../lib/counties.ts";
import { LEVEL_NAME, LEVEL_TEXT, levelOf, LOCAL_SOURCES, NATIONAL_SOURCES, sourcesFor, type Level } from "../../lib/coverage-levels.ts";
import { ThemePicker } from "../../components/ThemePicker.tsx";
import { pageMeta } from "../../lib/meta.ts";
import { SOURCE_GROUPS, type SourceGroup } from "../../lib/source-types.ts";
import { isoDate, longDate, today as todayOf } from "../../lib/time.ts";
export const metadata: Metadata = pageMeta("關於", "資料涵蓋範圍、來源、更新時間、隱私和安裝到手機的方法。", "/about");
const KINDS = Object.keys(CATEGORY) as (keyof typeof CATEGORY)[];
export default function Page() {
  const { sources } = publishedIndex(), day = todayOf(), full = completeness(publishedEvents(), day), open = unfinished(allClosures(), Date.parse(`${day}T00:00:00+08:00`));
  return (
    <div className="page prose">
      <h1>關於</h1>
      <p>這是免費、非營利的網站，讓車友出門前查某一天的封路，也整理全台的自行車、路跑和鐵人賽事。</p>
      <ThemePicker />
      <h2>使用限制</h2>
      <ul>
        <li>封路和活動都涵蓋全台，但各縣市的資料完整程度不同，見下方。</li>
        <li>看「今天」時會顯示省道的即時封閉，以及警廣通報的坍方和道路中斷，資料未經人工確認。沒有通報不代表道路一定暢通。河濱水門沒有可用的即時資料。</li>
        <li>不收錄只影響汽車專用道路的封閉。</li>
        <li>沒有查到封路，不代表一定沒有。臨時管制、公告延遲或漏收都可能發生。</li>
        <li>標示「概略」的路段，是因為公告沒有寫清楚起訖點，實際範圍可能較短。</li>
        <li>最早可查到 {longDate(HISTORY_START)}，過去的資料可能不完整。</li>
        <li>路線檢查的經過時間以均速推算，沒有算休息、紅燈和爬坡。</li>
        <li>請以主管機關公告和現場人員指揮為準。</li>
      </ul>
      <h2 id="coverage">各縣市的封路資料</h2>
      <ul>{(["full", "partial", "basic"] as Level[]).map((l) => <li key={l}><b>{LEVEL_NAME[l]}</b>：{LEVEL_TEXT[l]}</li>)}</ul>
      <p>全台都有：{NATIONAL_SOURCES.join("、")}。下表是另外檢查的地方來源。寫「沒有」的項目，請直接查當地主管機關。「封路」是今天和之後的筆數，0 筆不代表沒有封路。</p>
      <div className="table-wrap" role="region" aria-label="各縣市的封路來源" tabIndex={0}><table className="levels"><thead><tr><th scope="col">縣市</th><th scope="col">等級</th><th scope="col">封路</th><th scope="col">地方來源（種類）</th></tr></thead><tbody>{REGION_NAMES.flatMap((r) => REGIONS[r].map((c) => <tr key={c}><th scope="row">{COUNTIES[c]}<small className="muted">　{REGION_TEXT[r]}</small></th><td>{LEVEL_NAME[levelOf(c)]}</td><td>{open.filter((x) => x.city.includes(c)).length} 筆</td><td className="wrap">{LOCAL_SOURCES[c] ? KINDS.flatMap((k) => { const s = sourcesFor(c, k); return s.length ? [`${CATEGORY[k]}：${s.join("、")}`] : []; }).join("；") : "沒有"}</td></tr>))}</tbody></table></div>
      <h2 id="completeness">活動資料的完整度</h2>
      <p>{longDate(day)}統計，還沒結束的活動共 {full.total} 場。</p>
      <ul>
        {(Object.keys(FIELDS) as Field[]).map((k) => <li key={k}>有{FIELDS[k]}：{full.fields[k]} 場{full.fields[k] < full.total && `，還缺 ${full.total - full.fields[k]} 場`}</li>)}
        <li>已有封路資料：{full.closures.known} 場</li>
        <li>不需要封路：{full.closures.none} 場</li>
        <li>還沒查到封路公告：{full.closures.past + full.closures.unknown} 場，其中 {full.closures.past} 場有往年的管制可以參考</li>
      </ul>
      <p>缺資料的活動，賽前 60 天起每週重查，14 天起每天重查。你有官方連結的話，可以<a href={EVENT_INFO_URL} target="_blank" rel="noopener noreferrer">到 GitHub 補充</a>，核對後會放上來。</p>
      <h2>資料來源與更新時間</h2>
      <p>賽事和機關公告每天自動收集一次，經人工審核後才顯示。封路前一天還沒審核的政府公告，會標「未確認」先顯示。</p>
      <p>每一筆封路和活動的頁面都附有公告來源的連結。</p>
      {(Object.keys(SOURCE_GROUPS) as SourceGroup[]).map((g) => { const list = sources.filter((s) => s.group === g); return list.length > 0 && <details key={g} className="sources"><summary>{SOURCE_GROUPS[g]}（{list.length} 個）</summary><table><thead><tr><th scope="col">來源</th><th scope="col">最後擷取</th></tr></thead><tbody>{list.map((s) => <tr key={s.name}><td>{s.name}</td><td>{longDate(isoDate(s.fetchedAt))}</td></tr>)}</tbody></table></details>; })}
      <h2>地圖與授權</h2>
      <ul>
        <li>道路線形、縣市界線與底圖資料：© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap 貢獻者</a>，採 ODbL 授權。</li>
        <li>縣市判斷用的界線：內政部國土測繪中心開放資料，由 <a href="https://github.com/dkaoster/taiwan-atlas" target="_blank" rel="noopener noreferrer">taiwan-atlas</a>（MIT 授權）整理。</li>
        <li>底圖服務：<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>，樣式來自 OpenMapTiles。</li>
        <li>省道即時封閉：交通部公路局發布，取自國家災害防救科技中心<a href="https://alerts.ncdr.nat.gov.tw/" target="_blank" rel="noopener noreferrer">民生示警公開資料平台</a>。</li>
        <li>坍方和道路中斷通報，以及部分施工和管制資料：內政部警政署警察廣播電臺<a href="https://data.gov.tw/dataset/15221" target="_blank" rel="noopener noreferrer">即時路況</a>，採政府資料開放授權條款第 1 版。</li>
        {sources.some((s) => /TDX/.test(s.name)) && <li>部分施工和管制資料介接「交通部 TDX 平臺」（https://tdx.transportdata.tw）。</li>}
        <li>臺北市河濱自行車道、疏散門、橋梁和運動場地位置：臺北市政府工務局水利工程處、臺北市政府體育局，採政府資料開放授權條款第 1 版。</li>
        <li>採用政府開放資料時，依<a href="https://data.gov.tw/license" target="_blank" rel="noopener noreferrer">政府資料開放授權條款第 1 版</a>標示來源。</li>
      </ul>
      <h2 id="install">安裝到手機</h2>
      <ul>
        <li>iPhone、iPad：用 Safari 打開網站，按「分享」，選「加入主畫面」，再按「加入」。</li>
        <li>Android：用 Chrome 打開網站，按右上角選單，選「加到主畫面」或「安裝應用程式」。</li>
        <li>沒有網路時，可以看之前開過的內容；底圖和即時狀況需要連線。</li>
      </ul>
      <h2>隱私</h2><p>不需要登入。{UMAMI_WEBSITE_ID ? "用自行架設的 Umami 統計瀏覽次數，不使用 Cookie；它會收到你看了哪一頁、從哪個網站來、瀏覽器和裝置類型，以及大概的地區，不會收到你選的日期或搜尋的地名。路線檢查頁不載入 Umami。" : "也沒有使用分析工具。"}路線檢查的 GPX 只在你的瀏覽器裡處理，不會上傳，離開頁面就清除。你選的縣市、運動類型和外觀，只記在自己的瀏覽器裡。「我的位置」要你同意才會使用，只用來移動地圖，不會送出或儲存；移過去後，底圖服務會知道你在看哪一帶。地圖底圖由 OpenFreeMap 提供，載入時對方會收到一般的連線資訊。</p>
      <h2>回報錯誤</h2><p>發現漏掉的封路、標錯的路段或活動資料有誤，請<a href={REPORT_URL} target="_blank" rel="noopener noreferrer">到 GitHub 回報</a>。需要 GitHub 帳號。回報內容是公開的，請不要貼上 GPX 檔或個人資料。</p>
    </div>
  );
}
