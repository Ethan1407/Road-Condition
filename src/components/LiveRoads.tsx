import { LIVE, type Live, type LiveItem } from "../lib/live-types.ts";
import { datedWindow, longDate, isoDate } from "../lib/time.ts";

const GATES = "https://taipeiheo.aws-gov.org/public/realtime";
type Props = { live: Live | null; items: LiveItem[]; day: string; selected: string | null; onSelect: (id: string | null) => void; roads: boolean; gates: boolean };
/** 只在看「今天」時出現。抓不到時要說清楚，不能讓人以為沒有封閉 */
export function LiveRoads({ live, items, day, selected, onSelect, roads, gates }: Props) {
  return (
    <section className="live-box" aria-label="即時狀況">
      <h2><i className="ln live" aria-hidden="true" />即時狀況</h2>
      {roads && (live === null ? <p className="muted">載入省道封閉資料</p> : live.state === "unavailable" ? <p className="warn" role="status">省道即時封閉：目前無法取得，不代表沒有封閉。請查 <a href="https://168.thb.gov.tw/" target="_blank" rel="noopener noreferrer">公路局路況</a>。</p> : <>
        <p className="muted">即時資料，未經人工確認。只包含省道，資料時間 {isoDate(live.dataAt) === day ? "" : `${longDate(isoDate(live.dataAt))} `}{live.dataAt.slice(11, 16)}。</p>
        {!items.length && <p>雙北桃園的省道目前沒有發布中的封閉。</p>}
        <ul className="items">{items.map((i) => { const open = i.id === selected; return (
          <li key={i.id} className="item" id={`c-${i.id}`} data-open={open || undefined}>
            <h3><button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : i.id)}>{i.title}</button></h3>
            <p className="when">{datedWindow({ start: i.start, end: i.end })}{i.kind && `　${i.kind}`}</p>
            {open && <div className="detail"><dl><dt>地點</dt><dd>{i.area || "來源沒有寫"}</dd><dt>原因</dt><dd>{i.reason || "來源沒有寫"}</dd><dt>時間</dt><dd>可能延長或提前開放</dd><dt>自行車</dt><dd>公告沒有說明能否通行</dd><dt>位置</dt><dd>{i.point ? "地圖上只標代表點，實際範圍以公里數為準" : "還沒有座標，地圖上沒有標示"}</dd></dl>
              <p className="links"><a href={LIVE.site} target="_blank" rel="noopener noreferrer">來源：{LIVE.name}</a></p><p className="muted">最後更新：{longDate(isoDate(i.updatedAt))} {i.updatedAt.slice(11, 16)}</p></div>}
          </li>); })}</ul></>)}
      {gates && <p className="muted">河濱水門：即時狀態目前無法取得，不代表沒有關閉。臺北市可查<a href={GATES} target="_blank" rel="noopener noreferrer">水利處水情網站</a>；新北市、桃園市沒有找到公開的即時資料。</p>}
    </section>
  );
}
