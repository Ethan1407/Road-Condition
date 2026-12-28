import { LIVE, RADIO, type LiveAll, type LiveItem } from "../lib/live-types.ts";
import { datedWindow, isoDate, longDate, shortDate } from "../lib/time.ts";

const GATES = "https://taipeiheo.aws-gov.org/public/realtime";
type Props = { live: LiveAll | null; items: LiveItem[]; day: string; selected: string | null; onSelect: (id: string | null) => void; roads: boolean; gates: boolean };
/** 只在看「今天」時出現。抓不到時要說清楚，不能讓人以為沒有封閉 */
export function LiveRoads({ live, items, day, selected, onSelect, roads, gates }: Props) {
  const list = (radio: boolean) => { const mine = items.filter((i) => i.id.startsWith("pbs-") === radio); return !!mine.length && <ul className="items">{mine.map((i) => <Item key={i.id} i={i} radio={radio} open={i.id === selected} onSelect={onSelect} />)}</ul>; };
  const at = (l: { dataAt: string }) => `${isoDate(l.dataAt) === day ? "" : `${longDate(isoDate(l.dataAt))} `}${l.dataAt.slice(11, 16)}`;
  return (
    <section className="live-box" aria-label="即時狀況">
      <h2><i className="ln live" aria-hidden="true" />即時狀況</h2>
      {roads && <><p className="muted">即時資料，未經人工確認。</p>
        {live === null ? <p className="muted">載入即時資料</p> : <>
          {live.roads.state === "unavailable" ? <p className="warn" role="status">省道即時封閉：目前無法取得，不代表沒有封閉。請查 <a href="https://168.thb.gov.tw/" target="_blank" rel="noopener noreferrer">公路局路況</a>。</p>
            : <>{!items.some((i) => !i.id.startsWith("pbs-")) && <p>省道：沒有發布中的封閉。</p>}{list(false)}<p className="muted">省道資料時間 {at(live.roads)}</p></>}
          {live.radio.state === "unavailable" ? <p className="warn" role="status">警廣坍方與道路中斷通報：目前無法取得，不代表沒有坍方。</p>
            : <>{!items.some((i) => i.id.startsWith("pbs-")) && <p>警廣：沒有坍方或道路中斷的通報。沒有通報不代表道路一定暢通。</p>}{list(true)}<p className="muted">警廣最新一則通報 {at(live.radio)}</p></>}
        </>}</>}
      {gates && <p className="muted">河濱水門：即時狀態目前無法取得，不代表沒有關閉。臺北市可查<a href={GATES} target="_blank" rel="noopener noreferrer">水利處水情網站</a>；新北市、桃園市沒有找到公開的即時資料。</p>}
    </section>
  );
}
function Item({ i, radio, open, onSelect }: { i: LiveItem; radio: boolean; open: boolean; onSelect: Props["onSelect"] }) {
  const src = radio ? RADIO : LIVE;
  return (
    <li className="item" id={`c-${i.id}`} data-open={open || undefined}>
      <h3><button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : i.id)}>{i.title}</button></h3>
      <p className="when">{i.end ? datedWindow({ start: i.start, end: i.end }) : `${shortDate(isoDate(i.start))} ${i.start.slice(11, 16)} 起`}{i.kind && `　${i.kind}`}</p>
      {open && <div className="detail"><dl><dt>{radio ? "通報" : "地點"}</dt><dd>{i.area || "來源沒有寫"}</dd><dt>{radio ? "內容" : "原因"}</dt><dd>{i.reason || "來源沒有寫"}</dd><dt>時間</dt><dd>{i.end ? "可能延長或提前開放" : "來源沒有寫結束時間，現在可能已經排除"}</dd><dt>自行車</dt><dd>來源沒有說明能否通行</dd><dt>位置</dt><dd>{i.point ? "地圖上只標代表點，實際範圍以公里數為準" : "沒有座標，地圖上沒有標示"}</dd></dl>
        <p className="links"><a href={src.site} target="_blank" rel="noopener noreferrer">來源：{src.name}</a></p><p className="muted">最後更新：{longDate(isoDate(i.updatedAt))} {i.updatedAt.slice(11, 16)}</p></div>}
    </li>
  );
}
