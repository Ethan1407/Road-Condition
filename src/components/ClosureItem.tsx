import Link from "next/link";
import { loadEventSites, useLoad } from "../lib/client.ts";
import { ACCESS_TEXT, CATEGORY, SEVERITY_TEXT, type ActiveClosure } from "../lib/closures.ts";
import { closureStatus, closureWhen, closureWhere, uniq, windowIn } from "../lib/closure-text.ts";
import { isoDate, longDate, type Window } from "../lib/time.ts";

const READ = { text: "公告文字", image: "公告附圖" };

export function StatusLine({ item }: { item: ActiveClosure }) {
  const { styles, text } = closureStatus(item);
  return <span className="status">{styles.map((s) => <i key={s} className={`ln ${s}`} aria-hidden="true" />)}{text}{item.closure.verification === "unverified" && <b className="tag-unverified">未確認</b>}</span>;
}

export function ClosureItem({ item, day, now = 0, open, onToggle }: { item: ActiveClosure; now?: number; /** null 代表看的是一段期間，時段要寫日期 */ day: string | null; open: boolean; onToggle: () => void }) {
  const c = item.closure, approx = item.segments.some((s) => s.segment.extent === "approximate");
  const summary = closureWhen(item, day, now), text = (w: Window) => windowIn(item, day, w);
  const sites = useLoad("event-sites", loadEventSites), site = c.eventId && sites.state === "ready" ? sites.data[c.eventId] : undefined;
  const access = uniq(item.segments.map((s) => s.bicycleAccess)), sev = uniq(item.segments.map((s) => s.severity));
  return (
    <li className="item" id={`c-${c.id}`} data-open={open || undefined}>
      <h2><button type="button" aria-expanded={open} onClick={onToggle}>{c.title}</button></h2>
      <StatusLine item={item} />
      <p className="when">{summary}</p>
      {day === null && !open && <p className="where">{closureWhere(item)}</p>}
      {open && (
        <div className="detail">
          {c.eventId && <p className="event-links"><Link className="button" href={`/events/${c.eventId}`}>活動介紹</Link>{site && <a className="button second" href={site} target="_blank" rel="noopener noreferrer">活動網站</a>}</p>}
          <dl>
            <dt>種類</dt><dd>{CATEGORY[c.category]}</dd>
            <dt>影響程度</dt><dd>{sev.length === 1 ? SEVERITY_TEXT[sev[0]!] : "各路段不同"}</dd>
            <dt>自行車</dt><dd className={access.includes("closed") ? "strong" : undefined}>{access.length === 1 ? ACCESS_TEXT[access[0]!] : access.includes("closed") ? "部分路段不能通行" : "各路段不同"}</dd>
            {approx && <><dt>範圍</dt><dd>部分路段為概略位置，實際範圍可能較短</dd></>}
            {c.daily && <><dt>期間</dt><dd>{longDate(c.daily.from)}起，每天{c.daily.until ? `，到 ${longDate(c.daily.until)}` : "，尚未公布結束日"}</dd></>}
            {c.rainPolicy && <><dt>天候</dt><dd>{c.rainPolicy}</dd></>}
            {c.notes && <><dt>說明</dt><dd>{c.notes}</dd></>}
          </dl>
          <h3>路段</h3>
          <ul className="segments">{item.segments.map((s) => <li key={s.index}><span>{s.segment.name}{s.segment.extent === "approximate" && <small>（概略）</small>}</span><span>{s.windows.map(text).join("、").replaceAll("、每天 ", "、")}{sev.length > 1 && <small>{SEVERITY_TEXT[s.severity]}</small>}</span></li>)}</ul>
          <p className="links">{c.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">原始公告：{s.name}</a>)}</p>
          {c.verification === "unverified" && <p className="warn">這筆資料尚未審核，請以原始公告為準。</p>}
          <p className="muted">最後確認：{c.verifiedAt ? longDate(isoDate(c.verifiedAt)) : "尚未審核"}{c.sources.some((s) => s.readFrom) && `　資訊來自${uniq(c.sources.flatMap((s) => s.readFrom ?? [])).map((r) => READ[r]).join("、")}`}</p>
        </div>
      )}
    </li>
  );
}
