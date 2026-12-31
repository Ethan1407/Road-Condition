"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { activeBetween, activeOn, CATEGORY, isCategory, isRange, RANGES, type Category, type Range } from "../lib/closures.ts";
import { HISTORY_START, RECORDS_COMPLETE_FROM } from "../lib/config.ts";
import { loadClosures, loadClosuresBetween, loadIndex, useLive, useLoad, useNow, useUrl } from "../lib/client.ts";
import type { FirstItem } from "../lib/closure-text.ts";
import { PLACE_ZOOM, type Place } from "../lib/places.ts";
import type { Closure } from "../lib/schema.ts";
import { liveOn } from "../lib/live-types.ts";
import { addDays, atMinutes, clock, dayRange, isDate, longDate, shortDate, today as todayOf } from "../lib/time.ts";
import { ClosureItem } from "./ClosureItem.tsx";
import { LiveRoads } from "./LiveRoads.tsx";
import { PlaceSearch } from "./PlaceSearch.tsx";
import { Updated } from "./Updated.tsx";

const ClosureMap = dynamic(() => import("./ClosureMap.tsx").then((m) => m.ClosureMap), { ssr: false, loading: () => <div className="map"><p className="map-problem">地圖載入中</p></div> });
const LEGEND = [["full", "已公告，全線封閉"], ["partial", "已公告，部分管制"], ["estimated", "推測，尚未正式公告"], ["live", "即時狀況"], ["unverified", "未確認"]] as const;
const LAST_DAY = "2099-12-31";
type Snap = "peek" | "half" | "full";
const SNAPS: Snap[] = ["peek", "half", "full"];

export function MapPage({ first }: { first: FirstItem[] }) {
  const now = useNow();
  // 「今天」只能在使用者的瀏覽器決定，所以先顯示骨架
  return now === null ? <MapSkeleton first={first} /> : <Loaded now={now} today={todayOf(now)} first={first} />;
}
/** 骨架和載入後的版面同高，內容才不會跳動 */
export function MapSkeleton({ first }: { first: FirstItem[] }) {
  return <div className="map-page"><div className="controls skeleton"><p className="muted">載入中</p></div><div className="map" /><section className="panel"><div className="handle" /><div className="panel-scroll"><div className="live-box skeleton-line"><i className="ln live" aria-hidden="true" /><b>即時狀況</b><span>載入中</span></div><FirstList first={first} /></div></section></div>;
}
function FirstList({ first }: { first: FirstItem[] }) {
  return <><p className="count" role="status">接下來半年的封路，正在載入完整清單</p><ul className="items">{first.map((i) => <li key={i.id} className="item"><h2><span className="t">{i.title}</span></h2><span className="status">{i.styles.map((s) => <i key={s} className={`ln ${s}`} aria-hidden="true" />)}{i.status}</span><p className="when">{i.when}</p><p className="where">{i.where}</p></li>)}</ul></>;
}

function Loaded({ now, today, first }: { now: number; today: string; first: FirstItem[] }) {
  const { params, set } = useUrl();
  const raw = params.get("date"), tooOld = isDate(raw) && raw < HISTORY_START, date = isDate(raw) && !tooOld ? raw : today;
  const cats = useMemo(() => (params.get("type") ?? "").split(",").filter(isCategory), [params]);
  const tRaw = params.get("time"), minute = tRaw && /^([01]\d|2[0-3]):[03]0$/.test(tRaw) ? Number(tRaw.slice(0, 2)) * 60 + Number(tRaw.slice(3)) : null;
  // 快速區間從所選日期起算；自訂區間直接寫結束日
  // 首頁（網址沒有指定日期、時間或某一筆）直接看未來半年
  const home = ["date", "until", "range", "time", "id", "event"].every((k) => !params.has(k));
  const rRaw = params.get("range"), range = isRange(rRaw) ? rRaw : home ? "half" : null, uRaw = params.get("until"), until = range ? addDays(date, RANGES[range][1] - 1) : isDate(uRaw) && uRaw >= date ? uRaw : null;
  const from = date === today ? now : dayRange(date)[0], end = until ?? date, month = date.slice(0, 7), data = useLoad(month + (until ?? ""), () => (until ? loadClosuresBetween(month, until.slice(0, 7)) : loadClosures(month))), index = useLoad("index", loadIndex);
  const [wide] = useState(() => window.matchMedia("(min-width: 900px)").matches);
  const [filters, setFilters] = useState(false), [snap, setSnap] = useState<Snap>("half"), [place, setPlace] = useState<{ name: string; at: [number, number]; zoom: number } | null>(null), center = useRef<(() => [number, number] | undefined) | null>(null);
  const goTo = (p: Place) => setPlace({ name: p.name, at: p.at, zoom: PLACE_ZOOM[p.kind] ?? 16 });

  const items = data.state === "ready" ? (until ? activeBetween(data.data, from, until, cats) : activeOn(data.data, date, minute, cats)) : [];
  // 所選日期之後才開始的封路：點開才載入後面的月份，已經列在上面的不重複
  const span = `${date}~${end}`, [openSpan, setOpenSpan] = useState(""), showLater = openSpan === span, afterEnd = dayRange(end)[1];
  const lastMonth = index.state === "ready" ? (index.data.closureMonths.at(-1) ?? month) : month;
  const more = useLoad(showLater ? `later${end}${lastMonth}` : "", () => (showLater ? loadClosuresBetween(end.slice(0, 7), lastMonth) : Promise.resolve([])));
  const laterOf = (list: Closure[]) => { const shown = new Set(items.map((i) => i.closure.id)); return activeBetween(list, afterEnd, LAST_DAY, cats).filter((i) => !shown.has(i.closure.id)); };
  const hasLater = lastMonth > end.slice(0, 7) || (data.state === "ready" && laterOf(data.data).length > 0), later = showLater && more.state === "ready" ? laterOf(more.data) : [];
  const shown = later.length ? [...items, ...later] : items;
  const isToday = date === today, roads = !cats.length || cats.includes("mountain"), live = useLive(isToday, now);
  const alerts = isToday && roads && live ? liveOn([live.roads, live.radio].flatMap((l) => (l.state === "ok" ? l.items : [])), date, minute === null ? null : atMinutes(date, minute), now) : [];
  const eventId = params.get("event"), selected = params.get("id") ?? (eventId ? (items.find((i) => i.closure.eventId === eventId)?.closure.id ?? null) : null);
  // 日期一律寫進網址，免得改了別的條件後又被當成首頁
  const select = (id: string | null) => { set({ id, event: null, date, range }); if (id) setSnap((s) => (s === "peek" ? "half" : s)); };
  const clear = { id: null, event: null };
  // 換開始日：快速區間跟著移動；自訂區間保留結束日，除非結束日變成在前面
  const setDate = (d: string) => set({ date: d, range, until: !range && until ? (until < d ? d : until) : null, ...clear });
  const setUntil = (d: string) => set({ date: d < date ? d : date, until: d, range: null, time: null, ...clear });
  const setMode = (span: boolean) => set(span ? { date, until: until ?? addDays(date, 6), range: null, time: null, ...clear } : { date, until: null, range: null, ...clear });
  // 再按一次就回到只看所選的那一天
  const setRange = (r: Range) => set({ date, range: r === range ? null : r, until: null, time: null, ...clear });
  const pickDate = (label: string, value: string, change: (d: string) => void, min: string) => <label className="date-input"><span className="sr">{label}</span><input type="date" value={value} min={min} onChange={(e) => { const v = e.target.value; if (isDate(v) && v >= HISTORY_START) change(v); }} /></label>;

  // 從地圖點選時，把清單捲到那一筆（只捲清單，不動整頁）
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = selected && document.getElementById(`c-${selected}`), box = list.current;
    if (el && box) box.scrollTo({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8 });
  }, [selected]);

  const past = date < today, spanText = until ? (range && date === today ? RANGES[range][0] : `${shortDate(date)} 到 ${shortDate(until)}`) : "", noRecord = past && (!RECORDS_COMPLETE_FROM || date < RECORDS_COMPLETE_FROM);
  const toggle = (c: Category) => set({ type: (cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c]).join(",") });
  const slider = (key: string) => (
    <label className={`time ${key}`}><span>時間<output>{minute === null ? "整天" : clock(minute)}</output></span>
      <input type="range" min={0} max={48} value={minute === null ? 0 : minute / 30 + 1} aria-valuetext={minute === null ? "整天" : clock(minute)} onChange={(e) => { const v = Number(e.target.value); set({ date, time: v ? clock((v - 1) * 30) : null }); }} /></label>
  );

  return (
    <div className="map-page" data-snap={snap}>
      <h1 className="sr">封路地圖</h1>
      <section className="controls" aria-label="日期與篩選">
        <div className="date-row"><strong aria-live="polite">{until ? `${shortDate(date)} 到 ${shortDate(until)}` : longDate(date)}</strong><div className="mode" role="group" aria-label="日期方式"><button type="button" className="chip" aria-pressed={!until} onClick={() => setMode(false)}>單日</button><button type="button" className="chip" aria-pressed={!!until} onClick={() => setMode(true)}>區間</button></div>
          <button type="button" className="chip filter-toggle" aria-expanded={filters} onClick={() => setFilters(!filters)}>篩選{cats.length > 0 && ` ${cats.length}`}</button></div>
        <div className="date-pick">{until ? <>{pickDate("開始日期", date, setDate, HISTORY_START)}<span aria-hidden="true">到</span>{pickDate("結束日期", until, setUntil, date)}</> : pickDate("選擇日期", date, setDate, HISTORY_START)}</div>
        <div className="chips ranges" role="group" aria-label="接下來的封路">{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" className="chip" aria-pressed={r === range} onClick={() => setRange(r)}>{RANGES[r][0]}</button>)}</div>
        <div className="chips cats" data-open={filters || undefined} role="group" aria-label="封路種類"><button type="button" className="chip" aria-pressed={!cats.length} onClick={() => set({ type: null })}>全部種類</button>{(Object.keys(CATEGORY) as Category[]).map((c) => <button key={c} type="button" className="chip" aria-pressed={cats.includes(c)} onClick={() => toggle(c)}>{CATEGORY[c]}</button>)}</div>
        {tooOld && <p className="warn">最早只能查到 {longDate(HISTORY_START)}，已改為顯示今天。</p>}
        {past && <p className="history"><b>歷史資料</b>　可能不完整</p>}
      </section>
      <div className="map-area">
        <ClosureMap items={shown} live={alerts} selected={selected} onSelect={select} focus={selected} place={place} centerRef={center} label="封路地圖" />
        <PlaceSearch near={() => center.current?.()} onPick={goTo} onClear={() => setPlace(null)} />
        <details className="legend" open={wide}><summary>圖例</summary><ul>{LEGEND.map(([k, t]) => <li key={k}><i className={`ln ${k}`} aria-hidden="true" />{t}</li>)}</ul></details>
        {!until && slider("on-map")}
      </div>
      <section className="panel" aria-label="封路清單">
        <SheetHandle snap={snap} setSnap={setSnap} />
        <div className="panel-scroll" ref={list}>
          {!until && slider("in-panel")}
          {isToday && (roads || cats.includes("floodgate")) && <LiveRoads compact={!!until} live={live} items={alerts} day={date} selected={selected} onSelect={select} roads={roads} gates={!cats.length || cats.includes("floodgate")} />}
          {data.state === "loading" && (home ? <FirstList first={first} /> : <p role="status">載入封路資料</p>)}
          {data.state === "error" && <div className="warn" role="alert"><p>封路資料載入失敗，目前無法判斷有沒有封路。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>}
          {data.state === "ready" && <>
            <p className="count" role="status">{items.length ? `${spanText}查到 ${items.length} 項封路${until || minute === null ? "" : `（${clock(minute)}）`}` : cats.length || (!until && minute !== null) ? "這個篩選條件下沒有查到封路" : noRecord ? (until ? "沒有這段期間的紀錄" : "沒有這天的紀錄") : until ? `${spanText}沒有查到已公告的封路` : "目前沒有查到已公告的封路"}</p>
            {!items.length && !noRecord && <p className="muted">沒有查到不代表沒有封路，出發前請再確認主管機關公告。</p>}
            <ul className="items">{items.map((i) => <ClosureItem key={i.closure.id} now={now} item={i} day={until ? null : date} open={i.closure.id === selected} onToggle={() => select(i.closure.id === selected ? null : i.closure.id)} />)}</ul>
            {hasLater && <button type="button" className="later" aria-expanded={showLater} onClick={() => setOpenSpan(showLater ? "" : span)}>{showLater ? "收起未來封路路段" : "查看未來封路路段"}</button>}
            {showLater && <section aria-label="未來封路路段">
              {more.state === "loading" && <p role="status">載入未來的封路</p>}
              {more.state === "error" && <div className="warn" role="alert"><p>未來的封路載入失敗。</p><button type="button" className="chip" onClick={more.retry}>重新載入</button></div>}
              {more.state === "ready" && <><p className="count">{shortDate(end)} 之後查到 {later.length} 項封路</p><ul className="items">{later.map((i) => <ClosureItem key={i.closure.id} now={now} item={i} day={null} open={i.closure.id === selected} onToggle={() => select(i.closure.id === selected ? null : i.closure.id)} />)}</ul></>}
            </section>}
          </>}
          <div className="foot"><p className="muted">涵蓋臺北市、新北市、桃園市。</p><Updated updatedAt={index.state === "ready" ? index.data.updatedAt : null} now={now} /></div>
        </div>
      </section>
    </div>
  );
}

/** 手機底部抽屜的把手：只有把手接收拖曳，不會和地圖或清單的手勢互搶 */
function SheetHandle({ snap, setSnap }: { snap: Snap; setSnap: (s: Snap) => void }) {
  const start = useRef<number | null>(null), moved = useRef(false), i = SNAPS.indexOf(snap);
  const step = (d: number) => setSnap(SNAPS[Math.max(0, Math.min(2, i + d))]!);
  return (
    <button type="button" className="handle" aria-label={snap === "full" ? "縮小封路清單" : "展開封路清單"}
      onPointerDown={(e) => { start.current = e.clientY; moved.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={(e) => { const d = start.current === null ? 0 : e.clientY - start.current; start.current = null; if (Math.abs(d) > 24) { moved.current = true; step(d < 0 ? 1 : -1); } }}
      onPointerCancel={() => { start.current = null; }}
      onClick={() => { if (moved.current) { moved.current = false; return; } setSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "peek"); }}><i /></button>
  );
}
