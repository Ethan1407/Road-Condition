import type { Metadata } from "next";
import Link from "next/link";
import { reportLinks } from "../../lib/report.ts";
import { unfinished } from "../../lib/closures.ts";
import { EVENT_INFO_URL, HISTORY_START } from "../../lib/config.ts";
import { completeness, FIELDS, type Field } from "../../lib/missing.ts";
import { allClosures, publishedEvents, publishedIndex } from "../../lib/published.ts";
import { COUNTY_CODES, type CountyCode } from "../../lib/counties.ts";
import { LEVEL_NAME, LEVEL_TEXT, NATIONAL_SOURCES, type Level } from "../../lib/coverage-levels.ts";
import { CoverageTable } from "../../components/Coverage.tsx";
import { ThemePicker } from "../../components/ThemePicker.tsx";
import { pageMeta } from "../../lib/meta.ts";
import { SOURCE_GROUPS, type SourceGroup } from "../../lib/source-types.ts";
import { isoDate, longDate, today as todayOf } from "../../lib/time.ts";
export const metadata: Metadata = pageMeta("關於", "避封港是什麼、收錄哪些縣市、資料從哪裡來，以及怎麼安裝到手機。", "/about");
export default function Page() {
  const { sources } = publishedIndex(), day = todayOf(), full = completeness(publishedEvents(), day), open = unfinished(allClosures(), Date.parse(`${day}T00:00:00+08:00`));
  return (
    <div className="page prose">
      <h1>關於</h1>
      <p>這是免費、非營利的網站，讓車友出門前查某一天的封路，也整理全台的自行車、路跑和鐵人賽事。</p>
      <ul className="ways"><li><Link prefetch={false} href="/">查封路</Link><small>選日期和縣市，看哪裡不能騎</small></li><li><a href="/check">檢查路線</a><small>選 GPX 檔，看第幾公里會遇到封路</small></li><li><Link prefetch={false} href="/events">找活動</Link><small>日期、報名和封路狀態</small></li></ul>
      <p>其他說明：<Link prefetch={false} href="/privacy">隱私</Link>、<Link prefetch={false} href="/terms">聲明</Link>、<Link prefetch={false} href="/changes">更正紀錄</Link>。</p>
      <ThemePicker />
      <h2>使用限制</h2>
      <ul>
        <li>封路和活動都涵蓋全台，但各縣市的資料完整程度不同，見下方。</li>
        <li>從今天開始的日期，清單會包含省道的即時封閉，標「即時」，未經人工確認。沒有通報不代表道路一定暢通。</li>
        <li>坍方和落石沒有即時接入：警廣通報每週只更新一次，只有剛更新的 3 小時內會顯示。山區出發前請查<a href="https://168.thb.gov.tw/" target="_blank" rel="noopener noreferrer">公路局路況</a>。河濱水門也沒有即時資料。</li>
        <li>不收錄只影響汽車專用道路的封閉。</li>
        <li>沒有查到封路，不代表一定沒有。臨時管制、公告延遲或漏收都可能發生。</li>
        <li>標示「概略」的路段，是因為公告沒有寫清楚起訖點，實際範圍可能較短。</li>
        <li>最早可查到 {longDate(HISTORY_START)}，過去的資料可能不完整。</li>
        <li>路線檢查的經過時間以均速推算，沒有算休息、紅燈和爬坡。</li>
        <li>請以主管機關公告和現場人員指揮為準。</li>
      </ul>
      <h2 id="coverage">各縣市的封路資料</h2>
      <ul>{(["full", "partial", "basic"] as Level[]).map((l) => <li key={l}><b>{LEVEL_NAME[l]}</b>：{LEVEL_TEXT[l]}</li>)}</ul>
      <p>全台都有：{NATIONAL_SOURCES.join("、")}。下表是另外檢查的地方機關。寫「沒有」的項目，請直接查當地主管機關。「封路」是今天和之後的筆數，0 筆不代表沒有封路。</p>
      <p>只有最近 7 天真的讀到公告的機關才算，每天會更新。有些機關網站不接受國外連線，要由台灣的電腦代抓，沒有代抓的日子就會降為「基本」。</p>
      <CoverageTable counts={Object.fromEntries(COUNTY_CODES.map((c) => [c, open.filter((x) => x.city.includes(c)).length])) as Record<CountyCode, number>} />
      <h2 id="completeness">活動資料的完整度</h2>
      <p>{longDate(day)}統計，還沒結束的活動共 {full.total} 場。</p>
      <ul>
        {(Object.keys(FIELDS) as Field[]).map((k) => <li key={k}>有{FIELDS[k]}：{full.fields[k]} 場{full.fields[k] < full.total && `，還缺 ${full.total - full.fields[k]} 場`}</li>)}
        <li>已有封路資料：{full.closures.known} 場</li>
        <li>不需要封路：{full.closures.none} 場</li>
        <li>還沒查到封路公告：{full.closures.past + full.closures.unknown} 場，其中 {full.closures.past} 場有往年的管制可以參考</li>
      </ul>
      <p>缺資料的活動，賽前 60 天起每週重查，14 天起每天重查。你有官方連結的話，可以<a href={EVENT_INFO_URL} target="_blank" rel="noopener noreferrer">到 GitHub 補充</a>，核對後會放上來。</p>
      <h2 id="sources">資料從哪裡來</h2>
      <p>賽事和機關公告每天自動收集一次，經人工審核後才顯示。封路前一天還沒審核的政府公告，會標「未確認」先顯示。</p>
      <p>每一筆封路和活動的頁面都附有公告來源的連結。</p>
      {(Object.keys(SOURCE_GROUPS) as SourceGroup[]).map((g) => { const list = sources.filter((s) => s.group === g); return list.length > 0 && <details key={g} className="sources"><summary>{SOURCE_GROUPS[g]}（{list.length} 個）</summary><table><thead><tr><th scope="col">來源</th><th scope="col">最後擷取</th></tr></thead><tbody>{list.map((s) => <tr key={s.name}><td>{s.name}</td><td>{longDate(isoDate(s.fetchedAt))}</td></tr>)}</tbody></table></details>; })}
      <h2>地圖與授權</h2>
      <p>地圖和道路資料 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap 貢獻者</a>。省道即時封閉取自<a href="https://alerts.ncdr.nat.gov.tw/" target="_blank" rel="noopener noreferrer">民生示警公開資料平台</a>。{sources.some((s) => /TDX/.test(s.name)) && "部分施工和管制資料介接「交通部 TDX 平臺」（https://tdx.transportdata.tw）。"}完整的授權和政府資料標示見<Link prefetch={false} href="/licenses">授權</Link>。</p>
      <h2 id="install">安裝到手機</h2>
      <ul>
        <li>iPhone、iPad：用 Safari 打開網站，按「分享」，選「加入主畫面」，再按「加入」。</li>
        <li>Android：用 Chrome 打開網站，按右上角選單，選「加到主畫面」或「安裝應用程式」。</li>
        <li>沒有網路時，可以看之前開過的內容；底圖和即時狀況需要連線。</li>
      </ul>
      <h2 id="contact">回報錯誤</h2>
      <p>發現漏掉的封路、標錯的路段或活動資料有誤，請打開那一筆，按「回報這筆有誤」，會自動帶入標題和網址。其他問題從這裡回報。內容可能公開，請不要貼上 GPX 或個人資料。</p>
      <p className="links">{reportLinks().map((l) => <a key={l.kind} href={l.href} target="_blank" rel="noopener noreferrer">{l.text}</a>)}</p>
    </div>
  );
}
