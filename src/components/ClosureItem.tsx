import Link from "next/link";
import { loadEventSites, useLoad } from "../lib/client.ts";
import { ACCESS_TEXT, allTimes, CATEGORY, ruleText, SEVERITY_TEXT, verdict, type Access, type ActiveClosure } from "../lib/closures.ts";
import { closureStatus, closureWhen, closureWhere, segmentWhen, uniq } from "../lib/closure-text.ts";
import { COUNTIES } from "../lib/counties.ts";
import { dayRange, isoDate, longDate, ms, shortDate } from "../lib/time.ts";
import { ShareButton } from "./ShareButton.tsx";

const READ = { text: "公告文字", image: "公告附圖" };
/** 對車友的結論，放在每一筆最前面。用文字和符號，不只靠顏色 */
export const Verdict = ({ of: v }: { of: { kind: Access; text: string } }) => <span className={`ride ${v.kind}`}>{v.text}</span>;

export function StatusLine({ item }: { item: ActiveClosure }) {
  const { styles, text } = closureStatus(item);
  return <span className="status">{styles.map((s) => <i key={s} className={`ln ${s}`} aria-hidden="true" />)}{text}{item.closure.verification === "unverified" && <b className="tag-unverified">未確認</b>}</span>;
}

export function ClosureItem({ item, day, now = 0, open, onToggle }: { item: ActiveClosure; now?: number; /** null 代表看的是一段期間，時段要寫日期 */ day: string | null; open: boolean; onToggle: () => void }) {
  const c = item.closure, approx = item.segments.some((s) => s.segment.extent === "approximate"), v = verdict(item);
  const sites = useLoad("event-sites", loadEventSites), site = c.eventId && sites.state === "ready" ? sites.data[c.eventId] : undefined;
  const access = uniq(item.segments.map((s) => s.bicycleAccess)), sev = uniq(item.segments.map((s) => s.severity)), rules = allTimes(c).rules;
  const over = day !== null && now >= dayRange(day)[0] && item.segments.every((s) => s.windows.every((w) => ms(w.end) <= now));
  const first = item.segments.flatMap((s) => s.windows).map((w) => isoDate(w.start)).sort()[0];
  return (
    <li className="item" id={`c-${c.id}`} data-open={open || undefined}>
      <h2><button type="button" aria-expanded={open} onClick={onToggle}><Verdict of={v} />{c.title}</button></h2>
      <p className="when">{closureWhen(item, day, now)}{over && <b className="over">今天已結束</b>}</p>
      {!open && <p className="where">{closureWhere(item)}</p>}
      <StatusLine item={item} />
      {open && (
        <div className="detail">
          {v.kind === "unknown" && <p className="notice-line">{ACCESS_TEXT.unknown}</p>}
          <p className="event-links">{c.eventId && <Link className="button" href={`/events/${c.eventId}`}>活動介紹</Link>}{site && <a className="button second" href={site} target="_blank" rel="noopener noreferrer">活動網站</a>}<ShareButton title={c.title} path={`/?${new URLSearchParams({ date: day ?? first ?? "", id: c.id })}`} /></p>
          <h3>路段</h3>
          <ul className="segments">{item.segments.map((s) => <li key={s.index}><span>{s.segment.name}{s.segment.extent === "approximate" && <small>（概略）</small>}</span><span>{segmentWhen(item, day, s.windows)}{access.length > 1 && <small>{s.bicycleAccess === "unknown" ? "公告沒寫能否騎" : ACCESS_TEXT[s.bicycleAccess]}</small>}{sev.length > 1 && <small>{SEVERITY_TEXT[s.severity]}</small>}</span></li>)}</ul>
          <dl>
            <dt>種類</dt><dd>{CATEGORY[c.category]}</dd>
            <dt>縣市</dt><dd>{c.city.map((x) => COUNTIES[x]).join("、")}</dd>
            <dt>影響程度</dt><dd>{sev.length === 1 ? SEVERITY_TEXT[sev[0]!] : "各路段不同"}</dd>
            {approx && <><dt>範圍</dt><dd>部分路段為概略位置，實際範圍可能較短</dd></>}
            {rules[0] && <><dt>期間</dt><dd>{longDate(rules[0].from)}起，{ruleText(rules[0])}{rules[0].until ? `，到 ${longDate(rules[0].until)}` : "，尚未公布結束日"}{rules[0].except && `。${rules[0].except.map(shortDate).join("、")} 例外`}</dd></>}
            {c.rainPolicy && <><dt>天候</dt><dd>{c.rainPolicy}</dd></>}
            {c.notes && <><dt>說明</dt><dd>{c.notes}</dd></>}
          </dl>
          <p className="links">{c.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">原始公告：{s.name}</a>)}</p>
          {c.verification === "unverified" && <p className="warn">這筆資料尚未審核，請以原始公告為準。</p>}
          <p className="muted">最後確認：{c.verifiedAt ? longDate(isoDate(c.verifiedAt)) : "尚未審核"}{c.sources.some((s) => s.readFrom) && `　資訊來自${uniq(c.sources.flatMap((s) => s.readFrom ?? [])).map((r) => READ[r]).join("、")}`}</p>
        </div>
      )}
    </li>
  );
}
