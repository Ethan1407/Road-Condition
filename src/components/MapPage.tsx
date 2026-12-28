"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { activeBetween, activeOn, CATEGORY, isCategory, isRange, RANGES, type Category, type Range } from "../lib/closures.ts";
import { HISTORY_START, RECORDS_COMPLETE_FROM } from "../lib/config.ts";
import { loadClosures, loadClosuresBetween, loadIndex, useLive, useLoad, useNow, useUrl } from "../lib/client.ts";
import { liveOn } from "../lib/live-types.ts";
import { addDays, atMinutes, clock, isDate, isoDate, longDate, shortDate, today as todayOf } from "../lib/time.ts";
import { ClosureItem } from "./ClosureItem.tsx";
import { LiveRoads } from "./LiveRoads.tsx";

const ClosureMap = dynamic(() => import("./ClosureMap.tsx").then((m) => m.ClosureMap), { ssr: false, loading: () => <div className="map"><p className="map-problem">地圖載入中</p></div> });
const LEGEND = [["full", "已公告，全線封閉"], ["partial", "已公告，部分管制"], ["estimated", "推測，尚未正式公告"], ["live", "即時狀況"], ["unverified", "未確認"]] as const;
type Snap = "peek" | "half" | "full";
const SNAPS: Snap[] = ["peek", "half", "full"];

export function MapPage() {
  const now = useNow();
  // 「今天」只能在使用者的瀏覽器決定，所以先顯示骨架
  return now === null ? <MapSkeleton /> : <Loaded now={now} today={todayOf(now)} />;
}
export function MapSkeleton() { return <div className="map-page"><div className="controls"><p className="muted">載入中</p></div><div className="map" /><section className="panel" /></div>; }

function Loaded({ now, today }: { now: number; today: string }) {
  const { params, set } = useUrl();
  const raw = params.get("date"), tooOld = isDate(raw) && raw < HISTORY_START, date = isDate(raw) && !tooOld ? raw : today;
  const cats = useMemo(() => (params.get("type") ?? "").split(",").filter(isCategory), [params]);
  const tRaw = params.get("time"), minute = tRaw && /^([01]\d|2[0-3]):[03]0$/.test(tRaw) ? Number(tRaw.slice(0, 2)) * 60 + Number(tRaw.slice(3)) : null;
  const rRaw = params.get("range"), range = isRange(rRaw) ? rRaw : null, until = range && addDays(today, RANGES[range][1] - 1);
  const month = (range ? today : date).slice(0, 7), data = useLoad(month + (until ?? ""), () => (until ? loadClosuresBetween(month, until.slice(0, 7)) : loadClosures(month))), index = useLoad("index", loadIndex);
  const [wide] = useState(() => window.matchMedia("(min-width: 900px)").matches);
  const [filters, setFilters] = useState(false), [snap, setSnap] = useState<Snap>("half");

  const items = useMemo(() => (data.state === "ready" ? (until ? activeBetween(data.data, now, until, cats) : activeOn(data.data, date, minute, cats)) : []), [data, date, minute, cats, until, now]);
  const isToday = !range && date === today, roads = !cats.length || cats.includes("mountain"), live = useLive(isToday, now);
  const alerts = useMemo(() => (isToday && roads && live ? liveOn([live.roads, live.radio].flatMap((l) => (l.state === "ok" ? l.items : [])), date, minute === null ? null : atMinutes(date, minute), now) : []), [isToday, roads, live, date, minute, now]);
  const eventId = params.get("event"), selected = params.get("id") ?? (eventId ? (items.find((i) => i.closure.eventId === eventId)?.closure.id ?? null) : null);
  const select = (id: string | null) => { set({ id, event: null }); if (id) setSnap((s) => (s === "peek" ? "half" : s)); };
  const setDate = (d: string) => set({ date: d === today ? null : d, range: null, id: null, event: null });
  // 再按一次就回到今天
  const setRange = (r: Range) => set({ range: r === range ? null : r, date: null, time: null, id: null, event: null });

  // 從地圖點選時，把清單捲到那一筆（只捲清單，不動整頁）
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = selected && document.getElementById(`c-${selected}`), box = list.current;
    if (el && box) box.scrollTo({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8 });
  }, [selected]);

  const past = !range && date < today, noRecord = past && (!RECORDS_COMPLETE_FROM || date < RECORDS_COMPLETE_FROM);
  const toggle = (c: Category) => set({ type: (cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c]).join(",") });
  const slider = (key: string) => (
    <label className={`time ${key}`}><span>時間<output>{minute === null ? "整天" : clock(minute)}</output></span>
      <input type="range" min={0} max={48} value={minute === null ? 0 : minute / 30 + 1} aria-valuetext={minute === null ? "整天" : clock(minute)} onChange={(e) => { const v = Number(e.target.value); set({ time: v ? clock((v - 1) * 30) : null }); }} /></label>
  );

  return (
    <div className="map-page" data-snap={snap}>
      <h1 className="sr">封路地圖</h1>
      <section className="controls" aria-label="日期與篩選">
        <div className="date-row"><strong aria-live="polite">{until ? `${shortDate(today)} 到 ${shortDate(until)}` : longDate(date)}</strong>
          <label className="date-input"><span className="sr">選擇日期</span><input type="date" value={range ? "" : date} min={HISTORY_START} onChange={(e) => { const v = e.target.value; if (isDate(v) && v >= HISTORY_START) setDate(v); }} /></label>
          <button type="button" className="chip filter-toggle" aria-expanded={filters} onClick={() => setFilters(!filters)}>篩選{cats.length > 0 && ` ${cats.length}`}</button></div>
        <div className="chips ranges" role="group" aria-label="接下來的封路">{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" className="chip" aria-pressed={r === range} onClick={() => setRange(r)}>{RANGES[r][0]}</button>)}</div>
        <div className="chips cats" data-open={filters || undefined} role="group" aria-label="封路種類"><button type="button" className="chip" aria-pressed={!cats.length} onClick={() => set({ type: null })}>全部種類</button>{(Object.keys(CATEGORY) as Category[]).map((c) => <button key={c} type="button" className="chip" aria-pressed={cats.includes(c)} onClick={() => toggle(c)}>{CATEGORY[c]}</button>)}</div>
        {tooOld && <p className="warn">最早只能查到 {longDate(HISTORY_START)}，已改為顯示今天。</p>}
        {past && <p className="history"><b>歷史資料</b>　可能不完整</p>}
      </section>
      <div className="map-area">
        <ClosureMap items={items} live={alerts} selected={selected} onSelect={select} focus={selected} label="封路地圖" />
        <details className="legend" open={wide}><summary>圖例</summary><ul>{LEGEND.map(([k, t]) => <li key={k}><i className={`ln ${k}`} aria-hidden="true" />{t}</li>)}</ul></details>
        {!range && slider("on-map")}
      </div>
      <section className="panel" aria-label="封路清單">
        <SheetHandle snap={snap} setSnap={setSnap} />
        <div className="panel-scroll" ref={list}>
          {!range && slider("in-panel")}
          {isToday && (roads || cats.includes("floodgate")) && <LiveRoads live={live} items={alerts} day={date} selected={selected} onSelect={select} roads={roads} gates={!cats.length || cats.includes("floodgate")} />}
          {data.state === "loading" && <p role="status">載入封路資料</p>}
          {data.state === "error" && <div className="warn" role="alert"><p>封路資料載入失敗，目前無法判斷有沒有封路。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>}
          {data.state === "ready" && <>
            <p className="count" role="status">{items.length ? `${range ? RANGES[range][0] : ""}查到 ${items.length} 項封路${range || minute === null ? "" : `（${clock(minute)}）`}` : cats.length || (!range && minute !== null) ? "這個篩選條件下沒有查到封路" : noRecord ? "沒有這天的紀錄" : range ? `${RANGES[range][0]}沒有查到已公告的封路` : "目前沒有查到已公告的封路"}</p>
            {!items.length && !noRecord && <p className="muted">沒有查到不代表沒有封路，出發前請再確認主管機關公告。</p>}
            <ul className="items">{items.map((i) => <ClosureItem key={i.closure.id} item={i} day={range ? null : date} open={i.closure.id === selected} onToggle={() => select(i.closure.id === selected ? null : i.closure.id)} />)}</ul>
          </>}
          <p className="muted foot">涵蓋臺北市、新北市、桃園市。{index.state === "ready" && index.data.updatedAt && `資料更新：${longDate(isoDate(index.data.updatedAt))}`}</p>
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
