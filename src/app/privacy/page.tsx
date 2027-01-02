import type { Metadata } from "next";
import { StatsSwitch } from "../../components/StatsSwitch.tsx";
import { REPORT_FORM_URL, UMAMI_WEBSITE_ID } from "../../lib/config.ts";
import { pageMeta } from "../../lib/meta.ts";
export const metadata: Metadata = pageMeta("隱私", "避封港收集什麼、不收集什麼、哪些服務會收到你的連線，以及怎麼停用瀏覽統計。", "/privacy");
const A = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
export default function Page() {
  return (
    <div className="page prose">
      <h1>隱私</h1>
      <p>不用登入，不使用 Cookie，不放廣告，也不賣資料。</p>
      <h2>只留在你的裝置裡</h2>
      <ul>
        <li><b>GPX 路線</b>：只在你的瀏覽器裡比對，不會上傳。離開頁面就清除。</li>
        <li><b>我的位置</b>：你按下按鈕並同意才會使用，只用來移動地圖，不會送出或儲存。</li>
        <li><b>地名搜尋</b>：在你的瀏覽器裡比對，輸入的文字不會送出。</li>
        <li><b>你的選擇</b>：縣市、運動類型和外觀記在瀏覽器裡，清除網站資料就會消失。</li>
        <li><b>看過的頁面和封路資料</b>：存在瀏覽器裡，沒有網路時也能看。</li>
      </ul>
      <h2>會收到你連線的服務</h2>
      <p>瀏覽任何網站，對方都會收到你的 IP 位址、瀏覽器類型和你要看的網址。這個網站會連到：</p>
      <ul>
        <li><b>Vercel</b>：網站放在這裡。連線紀錄由 Vercel 保存，方式見<A href="https://vercel.com/legal/privacy-notice">Vercel 的隱私政策</A>。網址裡有你選的日期和縣市。</li>
        <li><b>OpenFreeMap</b>：提供地圖底圖。對方會知道你在看地圖的哪一帶，用「我的位置」或看路線檢查的結果時也一樣，但收不到你的 GPX。見<A href="https://openfreemap.org/privacy/">OpenFreeMap 的隱私政策</A>。</li>
        {UMAMI_WEBSITE_ID && <li><b>Umami</b>：我們自己架設的瀏覽統計，也放在 Vercel。</li>
        {REPORT_FORM_URL && <li><b>Google 表單</b>：按「填表單」回報時才會連到 Google，內容存在我們的 Google 帳號裡。請不要填個人資料。</li>}}
      </ul>
      <p>按下公告、報名或 GitHub 等連結後，就適用那個網站的規定。</p>
      {UMAMI_WEBSITE_ID && <>
        <h2>瀏覽統計</h2>
        <p>會記錄：看了哪一頁、頁面標題、從哪個網站來、瀏覽器和裝置類型、螢幕大小、語言，以及用 IP 位址推算的大概地區。用來了解哪些頁面有人看。</p>
        <p>不會記錄：你選的日期和縣市、搜尋的文字、位置和 GPX。路線檢查頁完全不載入統計。</p>
        <p>統計目前沒有設定自動刪除的期限。</p>
        <p>瀏覽器開啟「不要追蹤」時不會統計，也可以在這裡停用：</p>
        <StatsSwitch />
      </>}
      <h2>回報錯誤</h2>
      <p>到 GitHub 回報的內容所有人都看得到。請不要貼上 GPX、姓名、電話或住家位置。</p>
      <p className="muted">這份說明依網站程式的實際行為撰寫，未經律師審閱。最後更新：2027 年 1 月 2 日。</p>
    </div>
  );
}
