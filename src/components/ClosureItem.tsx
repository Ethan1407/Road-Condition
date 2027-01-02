import Link from "next/link";
import { loadEventSites, useLoad } from "../lib/client.ts";
import { accessText, allTimes, CATEGORY, ruleText, SEVERITY_TEXT, statusDetail, statusText, LIVE_NOTE, unknownNote, verdict, type ActiveClosure } from "../lib/closures.ts";
import { isStale } from "../lib/link-check.ts";
import { rideOf, type Ride } from "../lib/ride.ts";
import { closureWhen, closureWhere, segmentWhen, uniq } from "../lib/closure-text.ts";
import { COUNTIES } from "../lib/counties.ts";
import type { Closure } from "../lib/schema.ts";
import { splitSources } from "../lib/source-types.ts";
import { dayRange, isoDate, longDate, ms, shortDate } from "../lib/time.ts";
import { ReportThis } from "./Foot.tsx";
import { ShareButton } from "./ShareButton.tsx";

const READ = { text: "公告文字", image: "公告附圖" };
/** 對車友的結論，放在每一筆最前面。用文字和符號，不只靠顏色 */
export const Verdict = ({ ride, text }: { ride: Ride; text: string }) => <span className={`ride ${ride}`}>{text}</span>;

/** 公告直接列出；法條和辦公日曆這類查證用的收起來 */
export function Sources({ list }: { list: Closure["sources"] }) {
  const { notices, basis } = splitSources(list), links = (l: Closure["sources"]) => <p className="links">{l.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>)}</p>;
  return <><div className="sources-of"><h3>公告來源</h3>{links(notices)}</div>{basis.length > 0 && <details className="basis"><summary>判斷依據 {basis.length} 項</summary>{links(basis)}</details>}</>;
}
export function StatusLine({ item }: { item: ActiveClosure }) {
  const text = statusText(item.closure);
  return <span className="status">{item.closure.verification === "unverified" ? <b className="tag-unverified">{text}</b> : item.closure.verification === "live" ? <b className="tag-live">{text}</b> : text}</span>;
}

export function ClosureItem({ item, day, now = 0, open, onToggle }: { item: ActiveClosure; now?: number; /** null 代表看的是一段期間，時段要寫日期 */ day: string | null; open: boolean; onToggle: () => void }) {
  const c = item.closure, approx = item.segments.some((s) => s.segment.extent === "approximate"), v = verdict(item), live = c.verification === "live";
  const sites = useLoad("event-sites", loadEventSites), site = c.eventId && sites.state === "ready" ? sites.data[c.eventId] : undefined;
  const access = uniq(item.segments.map((s) => s.bicycleAccess)), sev = uniq(item.segments.map((s) => s.severity)), rules = allTimes(c).rules;
  const over = day !== null && now >= dayRange(day)[0] && item.segments.every((s) => s.windows.every((w) => ms(w.end) <= now));
  const first = item.segments.flatMap((s) => s.windows).map((w) => isoDate(w.start)).sort()[0];
  return (
    <li className="item" id={`c-${c.id}`} data-open={open || undefined}>
      <h2><button type="button" aria-expanded={open} onClick={onToggle}><Verdict ride={rideOf(item)} text={v.text} /><span className="name">{c.title}</span></button></h2>
      <p className="when">{closureWhen(item, day, now)}{over && <b className="over">今天已結束</b>}</p>
      {live && <p className="shut">{LIVE_NOTE}</p>}
      {now > 0 && isStale(c, now) && <p className="stale-note">最後確認：{longDate(isoDate(c.verifiedAt!))}，可能已經改變</p>}
      {!open && <div className="sub"><p className="where">{closureWhere(item)}</p><StatusLine item={item} /></div>}
      {open && (
        <div className="detail">
          {live && <p className="notice-line">即時資料，未經人工確認。公告沒寫自行車規定。{c.reopenUnsure ? "預定時間到了也不一定開放。" : "可能延長或提前開放。"}</p>}
          {v.kind === "unknown" && !live && <p className="notice-line">{unknownNote(c)}</p>}
          <p className="event-links">{c.eventId && <Link prefetch={false} className="button" href={`/events/${c.eventId}`}>活動介紹</Link>}{site && <a className="button second" href={site} target="_blank" rel="noopener noreferrer">活動網站</a>}<ShareButton title={c.title} path={`/?${new URLSearchParams({ date: day ?? first ?? "", id: c.id })}`} /></p>
          <h3>路段</h3>
          <ul className="segments">{item.segments.map((s) => <li key={s.index}><span>{s.segment.name}{s.segment.extent === "approximate" && <small>（概略）</small>}{(s.segment.direction === "forward" || s.segment.direction === "backward") && !/[往向上下]|[東西南北]往/.test(s.segment.name) && <small>只管單一方向</small>}</span><span>{segmentWhen(item, day, s.windows)}{access.length > 1 && <small>{accessText(c, s.bicycleAccess)}</small>}{sev.length > 1 && <small>{SEVERITY_TEXT[s.severity]}</small>}</span></li>)}</ul>
          {c.related && <ul className="related">{c.related.map((r) => <li key={r.id}><Link prefetch={false} href={`/?${new URLSearchParams({ date: day ?? first ?? "", id: r.id })}`}>{r.text}</Link></li>)}</ul>}
          <dl>
            <dt>公告狀態</dt><dd>{statusDetail(c)}</dd>
            <dt>種類</dt><dd>{CATEGORY[c.category]}</dd>
            <dt>縣市</dt><dd>{c.city.map((x) => COUNTIES[x]).join("、")}</dd>
            <dt>影響程度</dt><dd>{sev.length === 1 ? SEVERITY_TEXT[sev[0]!] : "各路段不同"}</dd>
            {approx && <><dt>範圍</dt><dd>{live ? "公里數換算不出位置，地圖只標大約地點，實際範圍以公里數為準" : "部分路段為概略位置，實際範圍可能較短"}</dd></>}
            {rules[0] && <><dt>期間</dt><dd>{longDate(rules[0].from)}起，{ruleText(rules[0])}{rules[0].until ? `，到 ${longDate(rules[0].until)}` : "，尚未公布結束日"}{rules[0].except && `。${rules[0].except.map(shortDate).join("、")} 例外`}</dd></>}
            {c.rainPolicy && <><dt>天候</dt><dd>{c.rainPolicy}</dd></>}
            {c.notes && <><dt>說明</dt><dd>{c.notes}</dd></>}
          </dl>
          <Sources list={c.sources} />
          {c.verification === "unverified" && <p className="warn">這筆資料尚未審核，請以原始公告為準。</p>}
          {live ? <p className="muted">來源最後更新：{longDate(isoDate(c.sources[0]!.fetchedAt))} {c.sources[0]!.fetchedAt.slice(11, 16)}</p> : <p className="muted">最後確認：{c.verifiedAt ? longDate(isoDate(c.verifiedAt)) : "尚未審核"}{c.sources.some((s) => s.readFrom) && `　資訊來自${uniq(c.sources.flatMap((s) => s.readFrom ?? [])).map((r) => READ[r]).join("、")}`}</p>}
          <ReportThis about={{ title: c.title, id: c.id, path: `/?${new URLSearchParams({ date: first ?? "", id: c.id })}` }} />
        </div>
      )}
    </li>
  );
}
