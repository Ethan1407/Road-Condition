import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ClosureText } from "../../../components/Coverage.tsx";
import { ReportThis } from "../../../components/Foot.tsx";
import { eventDates, NONE, Notice } from "../../../components/EventBits.tsx";
import { EventActions, EventMap } from "../../../components/EventLive.tsx";
import { CLOSURE_STATUS, SPORT } from "../../../lib/events.ts";
import { eventLd, ldText } from "../../../lib/event-ld.ts";
import { OPEN_GRAPH } from "../../../lib/config.ts";
import { publishedClosures, publishedEvents } from "../../../lib/published.ts";
import { clock, isoDate, longDate, toIso, ms } from "../../../lib/time.ts";

// 正式資料可能一場活動都還沒有。Next 會把沒列出的 id 交給頁面，由 notFound() 回 404。
type Props = { params: Promise<{ id: string }> };
export const generateStaticParams = () => publishedEvents().flatMap((e) => [e.id, ...(e.aliases ?? [])].map((id) => ({ id })));
export const dynamicParams = false;
const find = async (params: Props["params"]) => { const { id } = await params; return publishedEvents().find((e) => e.id === id || e.aliases?.includes(id)); };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await find(params); if (!e) return { title: "找不到活動" };
  const description = `${eventDates(e)}，${[e.venue.city, e.venue.name].filter(Boolean).join(" ")}。${CLOSURE_STATUS[e.closureStatus]}。`;
  return { title: e.name, description, alternates: { canonical: `/events/${e.id}` }, openGraph: { ...OPEN_GRAPH, title: `${e.status === "cancelled" ? "［已取消］" : ""}${e.name}（${eventDates(e)}）`, description, url: `/events/${e.id}` } };
}

const moment = (iso?: string, none = "尚未公布") => { if (!iso) return none; const t = toIso(ms(iso)); return `${longDate(t.slice(0, 10))} ${clock(Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)))}`; };
export default async function Page({ params }: Props) {
  const e = await find(params);
  if (!e) notFound();
  if ((await params).id !== e.id) permanentRedirect(`/events/${e.id}`); // 合併過的舊網址
  const closures = publishedClosures(e.id);
  return (
    <article className="page detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldText(eventLd(e)) }} />
      <p><Link prefetch={false} href="/events">回活動列表</Link></p>
      <h1>{e.name}</h1><Notice event={e} />
      <EventActions event={e} />
      <dl>
        <dt>日期</dt><dd>{eventDates(e)}</dd>
        <dt>起跑</dt><dd>{e.startTime ?? NONE}</dd>
        <dt>運動</dt><dd>{SPORT[e.sport]}</dd>
        <dt>地點</dt><dd>{e.venue.city ?? NONE}　{e.venue.name}</dd>
        <dt>距離</dt><dd>{e.distances.length ? e.distances.join("、") : NONE}</dd>
        <dt>主辦</dt><dd>{e.organizer ?? NONE}</dd>
        <dt>報名開始</dt><dd>{moment(e.registration.opensAt, e.registration.closed || e.registration.closesAt ? "主辦單位沒有寫" : undefined)}</dd>
        <dt>報名截止</dt><dd>{moment(e.registration.closesAt, e.registration.closed ? "已截止" : undefined)}</dd>
        <dt>官方網站</dt><dd>{e.officialUrl ? <a href={e.officialUrl} target="_blank" rel="noopener noreferrer">開啟官方網站</a> : NONE}</dd>
      </dl>
      {e.pastEdition && <p className="notice-line">{e.pastEdition.year} 年這場活動：{e.pastEdition.text}。今年還沒公布，只供參考，<a href={e.pastEdition.source.url} target="_blank" rel="noopener noreferrer">來源：{e.pastEdition.source.name}</a></p>}
      <h2>封路</h2><p><ClosureText e={e} /></p>
      {closures.length > 0 && <EventMap closures={closures} day={e.startDate} />}
      {e.pastClosures?.map((p) => <p key={p.year + p.text} className="notice-line">往年曾封閉（{p.year} 年）：{p.text}。{closures.length ? "" : "今年尚未公告。"}只供參考，<a href={p.source.url} target="_blank" rel="noopener noreferrer">來源：{p.source.name}</a></p>)}
      <h2>資料從哪裡來</h2>
      <ul>{e.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a><span className="muted">　讀取：{longDate(isoDate(s.fetchedAt))}</span></li>)}</ul>
      <ReportThis about={{ title: e.name, id: e.id, path: `/events/${e.id}` }} />
    </article>
  );
}
