import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "../../lib/meta.ts";
import { reportLinks } from "../../lib/report.ts";
export const metadata: Metadata = pageMeta("聲明", "避封港是非官方網站。資料可能有誤或延遲，請以主管機關公告和現場指揮為準。", "/terms");
export default function Page() {
  return (
    <div className="page prose">
      <h1>聲明</h1>
      <ul>
        <li><b>這不是官方網站</b>，和任何政府機關、主辦單位都沒有關係。</li>
        <li><b>資料可能有誤、不完整或延遲</b>。臨時封路、坍方和改期常常來不及收錄。沒有查到封路，不代表可以通行。</li>
        <li><b>請以主管機關公告和現場人員指揮為準</b>，不要只靠這個網站決定行程。山區和天候不佳時，出發前一定要再查一次。</li>
        <li>標「推測」「未確認」「即時」或「概略」的資料，還沒有經過完整確認。</li>
        <li>網站免費提供，不保證隨時能用。依法不能免除的責任不受影響。</li>
      </ul>
      <h2>連到其他網站</h2>
      <p>公告、報名和主辦單位的連結由對方負責，內容、收費和個人資料處理請看對方的規定。放連結不代表推薦或合作。</p>
      <h2 id="fix">更正和移除</h2>
      <p>主辦單位、政府機關或任何人發現資料有誤，或不希望某項內容出現在這裡，可以回報。請附上那一頁的網址和官方公告。</p>
      <ul>
        <li>會影響安全的錯誤優先處理。確認前，會先標示或暫時撤下。</li>
        <li>核對官方來源後更正。重要的更正會寫在<Link href="/changes" prefetch={false}>更正紀錄</Link>。</li>
        <li>已公告的封路屬於公開資訊，如果內容正確，可能會保留並附上來源。</li>
      </ul>
      <p className="links">{reportLinks().map((l) => <a key={l.kind} href={l.href} target="_blank" rel="noopener noreferrer">{l.text}</a>)}</p>
      <h2>資料和名稱</h2>
      <p>網站只整理日期、地點和路段等事實，並附上來源連結，不轉載公告全文和圖片。活動名稱和商標屬於各自的所有人。資料的使用條件見<Link href="/licenses" prefetch={false}>授權</Link>。</p>
      <p className="muted">這份聲明未經律師審閱。最後更新：2027 年 1 月 2 日。</p>
    </div>
  );
}
