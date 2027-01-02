"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { COUNTY_NAMES } from "../lib/counties.ts";
import { loadEventRoads, loadEvents, useLoad, useNow, useUrl } from "../lib/client.ts";
import { filterEvents, REG, SPORT, type EventFilter } from "../lib/events.ts";
import { saved } from "../lib/saved.ts";
import type { SportsEvent } from "../lib/schema.ts";
import { addDays, datedWindow, isDate, longDate, shortDate, today as todayOf, weekday, weekdayName } from "../lib/time.ts";
import { ClosureText } from "./Coverage.tsx";
import { Actions, NONE, Notice, RegText } from "./EventBits.tsx";

const CITY_KEY = "events-city", SPORT_KEY = "events-sport";
const store = { get: () => saved.get(CITY_KEY), set: (v: string) => saved.set(CITY_KEY, v) };
const QUICK = [["", "全部"], ["cycling", "自行車"], ["running", "路跑"], ["triathlon", "鐵人"], ["other", "其他"]] as const;

export function EventsPage({ coming, first }: { coming: SportsEvent[]; first: SportsEvent[] }) {
  const now = useNow();
  return now === null ? <EventsSkeleton first={first} /> : <Loaded now={now} coming={coming} />;
}
/** 程式載入前先看得到的內容：最近幾場活動。載入後換成依今天日期篩選的完整清單 */
export const EventsSkeleton = ({ first }: { first: SportsEvent[] }) => <div className="page events"><h1>活動行事曆</h1><p className="muted" role="status">載入完整清單</p><ul className="event-list">{first.slice(0, 8).map((e) => <li key={e.id}><p className="d"><time dateTime={e.startDate}>{shortDate(e.startDate)}</time><small>{weekdayName(e.startDate)}</small><small>{e.startDate.slice(0, 4)}</small></p><div><h2><a href={`/events/${e.id}`}>{e.name}</a></h2><p>{SPORT[e.sport]}　{e.venue.city ?? NONE}　{e.venue.name}</p></div></li>)}</ul></div>;

function Loaded({ now, coming }: { now: number; coming: SportsEvent[] }) {
  const { params, set } = useUrl(), today = todayOf(now), p = (k: string) => params.get(k) ?? "";
  const tab = p("tab") === "past" ? "past" : "upcoming", view = p("view") === "month" ? "month" : "list";
  const from = isDate(p("from")) ? p("from") : "", to = isDate(p("to")) ? p("to") : "";
  const f: EventFilter = { tab, from, to, sport: Object.hasOwn(SPORT, p("sport")) ? p("sport") : "", city: (COUNTY_NAMES as readonly string[]).includes(p("city")) ? p("city") : "", reg: Object.hasOwn(REG, p("reg")) ? p("reg") : "", q: p("q") };
  const month = today.slice(0, 7);
  // 過去活動要看時才下載
  const history = useLoad(tab + month, () => (tab === "past" ? loadEvents((m) => m <= month) : Promise.resolve([]))), data = tab === "past" ? history : { state: "ready" as const, data: coming };
  const events = data.state === "ready" ? filterEvents(data.data, f, today, now) : [];
  const [open, setOpen] = useState(false);

  // 只有網址沒帶任何條件時才套用上次選的縣市和運動，分享來的連結維持原樣
  useEffect(() => { if (window.location.search) return; const c = store.get(), s = saved.get(SPORT_KEY); set({ ...(c && (COUNTY_NAMES as readonly string[]).includes(c) ? { city: c } : {}), ...(s && Object.hasOwn(SPORT, s) ? { sport: s } : {}) }); }, [set]);
  const setSport = (v: string) => { saved.set(SPORT_KEY, v); set({ sport: v }); };
  const extra = [from || to, f.city, f.reg].filter(Boolean).length;
  const narrowed = extra > 0 || !!f.sport || !!f.q, clear = () => { store.set(""); saved.set(SPORT_KEY, ""); set({ sport: null, city: null, reg: null, from: null, to: null, q: null }); };
  const pick = (key: string, label: string, options: readonly (readonly [string, string])[], value: string, onChange = (v: string) => set({ [key]: v })) => (
    <label>{label}<select value={value} onChange={(e) => onChange(e.target.value)}><option value="">全部</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );

  return (
    <div className="page events">
      <h1>活動行事曆</h1>
      <div className="chips sports" role="group" aria-label="運動類型">{QUICK.map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={f.sport === k} onClick={() => setSport(k)}>{t}</button>)}</div>
      <div className="bar">
        <div className="chips" role="group" aria-label="活動時間">{([["upcoming", "即將舉行"], ["past", "過去活動"]] as const).map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={tab === k} onClick={() => set({ tab: k === "past" ? k : null, month: null, day: null })}>{t}</button>)}</div>
        <div className="chips" role="group" aria-label="顯示方式">{([["list", "列表"], ["month", "月曆"]] as const).map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={view === k} onClick={() => set({ view: k === "month" ? k : null, day: null })}>{t}</button>)}</div>
      </div>
      <div className="filters" data-open={open || undefined}>
        <label className="search"><span className="sr">搜尋名稱</span><input type="search" placeholder="搜尋活動名稱" value={p("q")} onChange={(e) => set({ q: e.target.value })} /></label>
        <button type="button" className="chip filter-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>篩選{extra > 0 && ` ${extra}`}</button>
        <div className="more">
          {pick("city", "縣市", COUNTY_NAMES.map((c) => [c, c] as const), f.city!, (v) => { store.set(v); set({ city: v }); })}
          {tab === "upcoming" && pick("reg", "報名", Object.entries(REG), f.reg!)}
          <label>從<input type="date" value={from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>到<input type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
          {narrowed && <button type="button" className="chip" onClick={clear}>清除篩選</button>}
        </div>
      </div>
      {tab === "past" && <p className="history"><b>歷史資料</b>　可能不完整</p>}
      {data.state === "loading" && <p role="status">載入活動資料</p>}
      {data.state === "error" && <div className="warn" role="alert"><p>活動資料載入失敗。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>}
      {data.state === "ready" && (view === "month" ? <Month key={tab} events={events} now={now} today={today} /> : <>
        <p className="count" role="status">{events.length ? `${events.length} 場活動` : "沒有符合條件的活動"}</p>
        {!events.length && <div className="next-step"><p>{narrowed ? "可能是篩選太窄，或這類活動還沒公布。" : tab === "past" ? "過去的活動可能沒有收錄。" : "目前沒有收錄到即將舉行的活動。"}</p><p>{narrowed && <button type="button" className="chip" onClick={clear}>清除篩選</button>}<button type="button" className="chip" onClick={() => set({ tab: tab === "past" ? null : "past", month: null, day: null })}>{tab === "past" ? "看即將舉行的活動" : "看過去活動"}</button></p></div>}
        <List key={JSON.stringify(f)} events={events} now={now} today={today} /></>)}
    </div>
  );
}

/** 一次畫太多場，手機會卡 */
const PAGE = 30;
function List({ events, now, today }: { events: SportsEvent[]; now: number; today: string }) {
  const [shown, setShown] = useState(PAGE), roads = useLoad("roads", loadEventRoads), roadsOf = (id: string) => (roads.state === "ready" ? roads.data[id] : undefined);
  return <><ul className="event-list">{events.slice(0, shown).map((e) => (
    <li key={e.id} data-cancelled={e.status === "cancelled" || undefined}>
      <p className="d"><time dateTime={e.startDate}>{shortDate(e.startDate)}</time><small>{weekdayName(e.startDate)}</small><small>{e.startDate.slice(0, 4)}</small></p>
      <div><h2><Link href={`/events/${e.id}`} prefetch={false}>{e.name}</Link></h2><Notice event={e} />
        <p>{SPORT[e.sport]}　{e.venue.city ?? NONE}　{e.venue.name}</p>
        <p className="muted">{e.distances.length ? e.distances.join("、") : `距離${NONE}`}　<RegText event={e} now={now} today={today} /></p>
        <p className="muted">封路：<ClosureText e={e} />{e.pastClosures && !roadsOf(e.id) && `，${e.pastClosures[0]!.year} 年曾封閉`}</p>
        {roads.state === "ready" && roads.data[e.id] && <details className="event-roads"><summary>封閉路段（{roads.data[e.id]!.length} 段）</summary><ul>{roads.data[e.id]!.map((r) => <li key={r.name}>{r.name}<small>{r.windows.map(datedWindow).join("、")}</small></li>)}</ul></details>}</div>
      <div className="actions"><Actions event={e} now={now} today={today} /></div>
    </li>))}</ul>
    {events.length > shown && <button type="button" className="chip more-events" onClick={() => setShown(shown + PAGE)}>再顯示 {Math.min(PAGE, events.length - shown)} 場（還有 {events.length - shown} 場）</button>}</>;
}

function Month({ events, now, today }: { events: SportsEvent[]; now: number; today: string }) {
  const { params, set } = useUrl();
  const raw = params.get("month") ?? "", month = isDate(raw + "-01") ? raw : (events[0]?.startDate ?? today).slice(0, 7);
  const first = month + "-01", next = addDays(first, 32).slice(0, 7), prev = addDays(first, -1).slice(0, 7);
  const byDay = useMemo(() => {
    const m = new Map<string, SportsEvent[]>();
    for (const e of events) for (let d = e.startDate; d <= (e.endDate ?? e.startDate); d = addDays(d, 1)) m.set(d, [...(m.get(d) ?? []), e]);
    return m;
  }, [events]);
  const days: string[] = []; for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  const day = params.get("day"), picked = day?.startsWith(month) ? (byDay.get(day) ?? []) : events.filter((e) => e.startDate <= days.at(-1)! && (e.endDate ?? e.startDate) >= first);
  const [y, m] = month.split("-").map(Number);
  return <>
    <div className="month-nav"><button type="button" className="chip" onClick={() => set({ month: prev, day: null })}>上個月</button><h2 aria-live="polite">{y} 年 {m} 月</h2><button type="button" className="chip" onClick={() => set({ month: next, day: null })}>下個月</button></div>
    <div className="month">
      {[..."日一二三四五六"].map((w) => <span key={w} className="wd" aria-hidden="true">{w}</span>)}
      {days.map((d, i) => { const list = byDay.get(d) ?? [], style = i ? undefined : { gridColumnStart: weekday(d) + 1 }, n = <span className="n">{Number(d.slice(8))}</span>;
        return list.length ? <button key={d} type="button" style={style} data-today={d === today || undefined} aria-pressed={d === day} onClick={() => set({ month, day: d === day ? null : d })}><span className="sr">{longDate(d)}，</span>{n}<span className="names">{list.map((e) => <span key={e.id}>{e.name}</span>)}</span><span className="dot">{list.length} 場</span></button>
          : <span key={d} className="day" style={style} data-today={d === today || undefined}>{n}</span>; })}
    </div>
    <p className="count" role="status">{day?.startsWith(month) ? longDate(day) : `${m} 月`}：{picked.length ? `${picked.length} 場活動` : "沒有符合條件的活動"}</p>
    <List key={month + day} events={picked} now={now} today={today} />
  </>;
}
