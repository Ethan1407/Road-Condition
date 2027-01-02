import { isAging, RADIO, type LiveAll, type LiveItem } from "../lib/live-types.ts";
import { datedWindow, isoDate, longDate, shortDate } from "../lib/time.ts";

const GATES = "https://taipeiheo.aws-gov.org/public/realtime";
/** 公路局的路況網站，給人看的 */
export const THB = "https://168.thb.gov.tw/";
const Thb = () => <a href={THB} target="_blank" rel="noopener noreferrer">公路局路況</a>;
/** 省道即時資料讀不到時，放在清單最上面 */
export const RoadsGone = () => <p className="warn" role="status"><b>省道即時封閉目前無法取得，</b>下面的清單可能少了剛發布的封閉。出發前請查<Thb />。</p>;
/** 沒有 3 小時內的坍方通報是常態，不是故障，所以只寫一行說明 */
export const NoRadio = () => <p className="muted">坍方通報沒有即時接入，山區出發前請查<Thb />。</p>;
const TDX = { name: "交通部 TDX 運輸資料流通服務", site: "https://tdx.transportdata.tw/" };
type Props = { now: number; live: LiveAll | null; /** 已經列在封路清單裡的省道即時封閉有幾項 */ listed: number; /** 坍方通報 */ items: LiveItem[]; day: string; selected: string | null; onSelect: (id: string | null) => void; roads: boolean; gates: boolean; /** 看一段期間時收成一行並寫出則數，先看到封路清單，資料回來時清單也不會被往下推 */ compact?: boolean };
/** 只在看「今天」時出現。抓不到時要說清楚，不能讓人以為沒有封閉 */
export function LiveRoads({ now, live, listed, items, day, selected, onSelect, roads, gates, compact = false }: Props) {
  const at = (l: { dataAt: string }) => `${isoDate(l.dataAt) === day ? "" : `${longDate(isoDate(l.dataAt))} `}${l.dataAt.slice(11, 16)}`;
  const body = <>
      {roads && <><p className="muted">即時資料，未經人工確認。</p>
        {live === null ? <p className="muted">載入即時資料</p> : <>
          {live.roads.state === "unavailable" ? <p className="warn" role="status">省道即時封閉：目前無法取得，不代表沒有封閉。請查<Thb />。</p>
            : <><p>{listed ? `省道：${listed} 項封閉，已列在封路清單裡，標「即時」。` : "省道：沒有發布中的封閉。"}</p><p className="muted">{live.roads.fetchedAt && `檢查時間 ${at({ dataAt: live.roads.fetchedAt })}，`}最新示警時間 {at(live.roads)}</p></>}
          {live.radio.state === "unavailable" ? <NoRadio />
            : <>{live.radio.via === "tdx" && <p className="warn" role="status">警廣目前無法取得，改用 TDX 的省道通報，沒有包含市區和縣道。</p>}
              {isAging(live.radio, now) && <p className="warn" role="status">資料可能已過時，這是 {at({ dataAt: live.radio.fetchedAt! })} 抓取的內容。</p>}
              {!items.length && <p>{live.radio.via === "tdx" ? "TDX 省道" : "警廣"}：沒有坍方或道路中斷的通報。沒有通報不代表道路一定暢通。</p>}{items.length > 0 && <ul className="items">{items.map((i) => <Item key={i.id} i={i} open={i.id === selected} onSelect={onSelect} />)}</ul>}
              <p className="muted">{live.radio.via === "tdx" ? "TDX 資料時間" : "警廣最新一則通報"} {at(live.radio)}{live.radio.fetchedAt && !isAging(live.radio, now) && `，抓取時間 ${at({ dataAt: live.radio.fetchedAt })}`}</p></>}
        </>}</>}
      {gates && <p className="muted">河濱水門：即時狀態目前無法取得，不代表沒有關閉。臺北市可查<a href={GATES} target="_blank" rel="noopener noreferrer">水利處水情網站</a>，其他縣市沒有找到公開的即時資料。</p>}
  </>;
  if (!compact) return <section className="live-box" aria-label="即時狀況"><h2><i className="warn-sign" aria-hidden="true">▲</i>即時狀況</h2>{body}</section>;
  const gone = live?.roads.state === "unavailable";
  return <section aria-label="即時狀況"><details className="live-box" open={items.some((i) => i.id === selected) || undefined}><summary><i className="warn-sign" aria-hidden="true">▲</i><b>即時狀況</b>{roads && <span>{live === null ? "載入中" : [listed ? `省道封閉 ${listed} 項` : gone ? "" : "省道沒有封閉通報", items.length ? `坍方 ${items.length} 則` : "", gone ? "部分資料目前無法取得" : ""].filter(Boolean).join("，")}</span>}</summary>{body}</details></section>;
}
function Item({ i, open, onSelect }: { i: LiveItem; open: boolean; onSelect: Props["onSelect"] }) {
  const src = i.id.startsWith("tdx-") ? TDX : RADIO;
  return (
    <li className="item" id={`c-${i.id}`} data-open={open || undefined}>
      <h3><button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : i.id)}>{i.title}</button></h3>
      <p className="when">{i.end ? datedWindow({ start: i.start, end: i.end }) : `${shortDate(isoDate(i.start))} ${i.start.slice(11, 16)} 起`}{i.kind && `　${i.kind}`}</p>
      {open && <div className="detail"><dl><dt>通報</dt><dd>{i.area || "通報沒有寫"}</dd><dt>內容</dt><dd>{i.reason || "通報沒有寫"}</dd><dt>時間</dt><dd>{i.end ? "可能延長或提前開放" : "通報沒有寫結束時間，現在可能已經排除"}</dd><dt>自行車</dt><dd>通報沒有寫能不能騎</dd><dt>位置</dt><dd>{i.point ? "地圖上只標大約位置，實際範圍以公里數為準" : "沒有座標，地圖上沒有標示"}</dd></dl>
        <p className="links"><a href={src.site} target="_blank" rel="noopener noreferrer">看原始資料：{src.name}</a></p><p className="muted">最後更新：{longDate(isoDate(i.updatedAt))} {i.updatedAt.slice(11, 16)}</p></div>}
    </li>
  );
}
