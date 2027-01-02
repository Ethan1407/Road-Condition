"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { activeBetween, activeOn, arrange, arrangeSpan, cannotRide, verdict, CATEGORY, isCategory, isRange, RANGES, type ActiveClosure, type Category, type Range } from "../lib/closures.ts";
import { HISTORY_START, RECORDS_COMPLETE_FROM, SITE_NAME } from "../lib/config.ts";
import { loadClosures, loadIndex, useLive, useLoad, useNow, useUrl } from "../lib/client.ts";
import type { FirstItem } from "../lib/closure-text.ts";
import { COUNTIES, COUNTY_BOUNDS, isCounty, regionOf, REGIONS, REGION_TEXT, REGION_NAMES, TAIWAN_BOUNDS, type CountyCode } from "../lib/counties.ts";
import { emptyText, LEVEL_NAME, levelOf, levelText } from "../lib/coverage-levels.ts";
import { useReach } from "./Coverage.tsx";
import { presets } from "../lib/days.ts";
import type { Bounds } from "../lib/map-marks.ts";
import { PLACE_ZOOM, type Place } from "../lib/places.ts";
import type { Closure } from "../lib/schema.ts";
import { mergeLive } from "../lib/live-closure.ts";
import { liveOn } from "../lib/live-types.ts";
import { saved } from "../lib/saved.ts";
import { isoDate, addDays, atMinutes, clock, dayRange, isDate, longDate, shortDate, today as todayOf, weekdayName } from "../lib/time.ts";
import { RIDE, RIDES } from "../lib/ride.ts";
import { ClosureItem, Verdict } from "./ClosureItem.tsx";
import { Sign } from "./Sign.tsx";
import { FootLinks } from "./Foot.tsx";
import { LiveRoads, RoadsGone } from "./LiveRoads.tsx";
import { Logo } from "./Logo.tsx";
import { PlaceSearch } from "./PlaceSearch.tsx";
import { Stale, Updated } from "./Updated.tsx";

const ClosureMap = dynamic(() => import("./ClosureMap.tsx").then((m) => m.ClosureMap), { ssr: false, loading: () => <div className="map"><p className="map-problem">地圖載入中</p></div> });
/** 首頁預設的期間 */
const HOME: Range = "half";
const LAST_DAY = "2099-12-31", ALL: Bounds = [...TAIWAN_BOUNDS[0], ...TAIWAN_BOUNDS[1]];
type Snap = "peek" | "half" | "full";
const SNAPS: Snap[] = ["peek", "half", "full"], SHORT: Record<Range, string> = { week: "一週", month: "一個月", half: "半年" };
/** 手機抽屜的高度，要和 globals.css 的 --sheet 一致 */
const SHEET = { peek: 0.16, half: 0.5, full: 0.5 } as const;
const narrow = () => window.matchMedia("(max-width: 899px)").matches;

export function MapPage({ first }: { first: FirstItem[] }) {
  const now = useNow();
  // 「今天」只能在使用者的瀏覽器決定，所以先顯示骨架
  return now === null ? <MapSkeleton first={first} /> : <Loaded now={now} today={todayOf(now)} first={first} />;
}
const Brand = () => <Link href="/" prefetch={false} className="map-brand"><Logo /><b>{SITE_NAME}</b></Link>;
/** 每次都看得到，但不跳視窗 */
const Hint = () => <p className="hint"><span>非官方網站，出發前請以公告和現場為準</span><a href="/check">檢查我的 GPX 路線</a></p>;
/** 骨架和載入後的版面同高，內容才不會跳動 */
export function MapSkeleton({ first }: { first: FirstItem[] }) {
  return <div className="map-page" data-snap="half"><div className="controls skeleton"><div className="bar-row"><Brand /><span className="muted">載入中</span></div></div><div className="map-area"><div className="map" /></div><section className="panel"><div className="handle"><i /></div><div className="panel-scroll"><p className="count" role="status">{FIRST_TEXT}</p><p className="level">各縣市的資料完整程度不同</p><div className="live-box skeleton-line"><b>即時狀況</b><span>載入中</span></div><Hint /><FirstList first={first} /></div></section></div>;
}
const FIRST_TEXT = "近期的封路，正在載入接下來半年的清單";
function FirstList({ first }: { first: FirstItem[] }) {
  return <><h2 className="span-head">今天和未來 7 天</h2><ul className="items">{first.map((i) => <li key={i.id} className="item"><h2><span className="t"><Verdict ride={i.ride} text={i.verdict.text} /><span className="name">{i.title}</span></span></h2><p className="when">{i.when}</p><div className="sub"><p className="where">{i.where}</p><span className="status">{i.status}</span></div></li>)}</ul></>;
}

function Loaded({ now, today, first }: { now: number; today: string; first: FirstItem[] }) {
  const { params, set } = useUrl();
  // 首頁（網址沒有寫日期、區間或時間）看接下來半年。今天寫成 date=today，過了午夜會跟著換
  const dRaw = params.get("date"), raw = dRaw === "today" ? today : dRaw, tooOld = isDate(raw) && raw < HISTORY_START, date = isDate(raw) && !tooOld ? raw : today, isToday = date === today;
  const cats = useMemo(() => (params.get("type") ?? "").split(",").filter(isCategory), [params]);
  const tRaw = params.get("time"), minute = tRaw && /^([01]\d|2[0-3]):[03]0$/.test(tRaw) ? Number(tRaw.slice(0, 2)) * 60 + Number(tRaw.slice(3)) : null;
  // 快速區間從所選日期起算；自訂區間直接寫結束日
  const rRaw = params.get("range"), uRaw = params.get("until"), range = isRange(rRaw) ? rRaw : !dRaw && !uRaw && !tRaw ? HOME : null, until = range ? addDays(date, RANGES[range][1] - 1) : isDate(uRaw) && uRaw > date ? uRaw : null;
  // 縣市：網址優先；分享來的連結指定了某一筆時，不套用上次記住的縣市，免得被篩掉
  const cRaw = params.get("city"), [remembered] = useState(() => saved.get("county")), [linked, setLinked] = useState(() => params.has("id") || params.has("event"));
  const county: CountyCode | null = isCounty(cRaw) ? cRaw : cRaw === null && !linked && isCounty(remembered) ? remembered : null;
  const regions = county ? [regionOf(county)] : REGION_NAMES, area = county ? COUNTY_BOUNDS[county] : ALL;
  const from = isToday ? now : dayRange(date)[0], end = until ?? date, where = county ?? "all", data = useLoad(`${date.slice(0, 7)}~${end.slice(0, 7)}@${regions.join()}`, () => loadClosures(date.slice(0, 7), end.slice(0, 7), regions)), index = useLoad("index", loadIndex);
  const [mapOn, setMapOn] = useState(false); if (!mapOn && data.state !== "loading") setMapOn(true);
  const [wide] = useState(() => !narrow());
  const [open, setOpen] = useState(false), [more, setMore] = useState<"date" | null>(null), [snap, setSnap] = useState<Snap>("half"), [place, setPlace] = useState<{ name: string; at: [number, number]; zoom: number } | null>(null), [locating, setLocating] = useState(""), center = useRef<(() => [number, number] | undefined) | null>(null);
  const goTo = (p: Place) => setPlace({ name: p.name, at: p.at, zoom: PLACE_ZOOM[p.kind] ?? 16 });
  // 位置只用來移動地圖，不送出、不儲存
  const locate = () => {
    if (!("geolocation" in navigator)) { setLocating("這個瀏覽器不支援定位"); return; }
    setLocating("定位中"); navigator.geolocation.getCurrentPosition((p) => { setLocating(""); setPlace({ name: "我的位置", at: [p.coords.longitude, p.coords.latitude], zoom: 14 }); }, (e) => setLocating(e.code === e.PERMISSION_DENIED ? "沒有取得定位權限" : "目前無法定位"), { timeout: 15_000, maximumAge: 60_000 });
  };

  // 省道即時封閉和其他封路放在同一份清單，數字、地圖和縣市標籤才會一致。只在從今天開始的日期出現；讀不到封路資料時仍然列出
  const live = useLive(date >= today, now), liveRoads = live?.roads.state === "ok" ? live.roads.items : [], onRoads = isToday ? liveOn(liveRoads, date, null, now) : [];
  // 之後的日期不列即時封閉，但公告寫明到那天還沒解除的要提醒
  const until0 = (i: (typeof liveRoads)[number]) => i.end !== null && Date.parse(i.end) > dayRange(date)[0], still = date > today ? mergeLive([], liveRoads.filter(until0), now).filter((c) => !county || c.city.includes(county) || !c.city.length) : [];
  const ours = mergeLive(data.state === "ready" ? data.data : [], onRoads, now).filter((c) => !county || c.city.includes(county) || (c.verification === "live" && !c.city.length));
  const items = until ? activeBetween(ours, from, until, cats) : activeOn(ours, date, minute, cats), spans = until ? arrangeSpan(items, from) : null, day = spans ? null : arrange(items, isToday ? (minute === null ? now : atMinutes(date, minute)) : null);
  const long = spans?.long ?? day!.long, main = day?.main ?? [...spans!.soon, ...spans!.rest], split = isToday && spans && spans.soon.length + spans.rest.length > 0 ? spans : null, longShut = long.filter((i) => cannotRide(verdict(i).kind)).length;
  // 所選日期之後才開始的封路：點開才載入後面的月份，已經列在上面的不重複
  const span = `${date}~${end}@${where}`, [openSpan, setOpenSpan] = useState(""), showLater = openSpan === span, afterEnd = dayRange(end)[1];
  const lastMonth = index.state === "ready" ? (index.data.lastMonth ?? end.slice(0, 7)) : end.slice(0, 7);
  const future = useLoad(showLater ? `later${span}${lastMonth}` : "", () => (showLater ? loadClosures(end.slice(0, 7), lastMonth, regions) : Promise.resolve([])));
  const laterOf = (list: Closure[]) => { const shown = new Set(items.map((i) => i.closure.id)); return activeBetween(list.filter((c) => !county || c.city.includes(county)), afterEnd, LAST_DAY, cats).filter((i) => !shown.has(i.closure.id)); };
  const hasLater = lastMonth > end.slice(0, 7) || laterOf(ours).length > 0, later = showLater && future.state === "ready" ? laterOf(future.data) : [];
  const shown = later.length ? [...items, ...later] : items;
  const roads = !cats.length || cats.includes("mountain"), liveCount = items.filter((i) => i.closure.verification === "live").length;
  const alerts = isToday && roads && live ? liveOn(live.radio.state === "ok" ? live.radio.items : [], date, minute === null ? null : atMinutes(date, minute), now).filter((i) => !county || i.county === county || i.county === null) : [];
  const eventId = params.get("event"), idRaw = params.get("id"), selected = idRaw ? (shown.find((i) => i.closure.aliases?.includes(idRaw))?.closure.id ?? idRaw) /* 合併掉的舊編號 */ : (eventId ? (items.find((i) => i.closure.eventId === eventId)?.closure.id ?? null) : null);
  // 縣市一起寫進網址，選到某一筆後重新整理才不會換掉
  const select = (id: string | null) => { set({ id, event: null, city: county ?? (cRaw === "all" ? "all" : null) }); if (id) setSnap((s) => (s === "peek" ? "half" : s)); };
  const clear = { id: null, event: null };
  /** 今天寫成 today，午夜後才會跟著換 */
  const on = (d: string) => (d === today ? "today" : d);
  const setDate = (d: string) => set({ date: on(d), range, until: !range && until && until > d ? until : null, ...clear });
  const setUntil = (d: string) => set({ date: on(d < date ? d : date), until: d > date ? d : null, range: null, time: null, ...clear });
  const setMode = (s: boolean) => set(s ? { date: on(date), until: until ?? addDays(date, 6), range: null, time: null, ...clear } : { date: on(date), until: null, range: null, ...clear });
  const setRange = (r: Range) => { set({ date: on(date), range: r === range ? null : r, until: null, time: null, ...clear }); };
  const setCounty = (c: string) => { saved.set("county", isCounty(c) ? c : ""); setLinked(false); setPlace(null); set({ city: isCounty(c) ? c : remembered ? "all" : null, ...clear }); };
  const quick = presets(today), pressed = range ? undefined : quick.find((q) => q.from === date && q.to === end)?.key, first3 = quick.slice(0, 3), others = quick.slice(3), farther = !first3.some((q) => q.key === pressed), filtered = !!county || cats.length > 0 || date !== today || range !== HOME;
  const clearAll = () => { saved.set("county", ""); setLinked(false); setPlace(null); setMore(null); set({ date: null, range: null, until: null, time: null, type: null, city: remembered ? "all" : null, ...clear }); };
  const day1 = (q: (typeof quick)[number]) => <button key={q.key} type="button" className="chip" aria-pressed={pressed === q.key} onClick={() => { setMore(null); set({ date: on(q.from), until: q.to > q.from ? q.to : null, range: null, ...(q.to > q.from ? { time: null } : {}), ...clear }); }}>{q.label}</button>;
  const pickDate = (label: string, value: string, change: (d: string) => void, min: string) => <label className="date-input"><span className="sr">{label}</span><input type="date" value={value} min={min} onChange={(e) => { const v = e.target.value; if (isDate(v) && v >= HISTORY_START) change(v); }} /></label>;

  // 從地圖點選時，把清單捲到那一筆（只捲清單，不動整頁）
  const list = useRef<HTMLDivElement>(null), hasLive = live !== null;
  useEffect(() => {
    const el = selected && document.getElementById(`c-${selected}`), box = list.current;
    if (el && box) box.scrollTo({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8 });
  }, [selected, data.state, hasLive]); // 即時封閉比較晚到，到了再捲一次

  const spanText = until ? (range && isToday ? RANGES[range][0] : `${shortDate(date)} 到 ${shortDate(until)}`) : "", dayText = until ? spanText : pressed === "today" ? `今天 ${shortDate(date)}（${weekdayName(date).slice(1)}）` : pressed === "tomorrow" ? `明天 ${shortDate(date)}（${weekdayName(date).slice(1)}）` : longDate(date);
  const reach = useReach(), past = end < today, noRecord = past && (!RECORDS_COMPLETE_FROM || date < RECORDS_COMPLETE_FROM), placeText = county ? COUNTIES[county] : "全台";
  const slider = (key: string) => (
    <label className={`time ${key}`}><span>時間<output>{minute === null ? "整天" : clock(minute)}</output></span>
      <input type="range" min={0} max={48} value={minute === null ? 0 : minute / 30 + 1} aria-valuetext={minute === null ? "整天" : clock(minute)} onChange={(e) => { const v = Number(e.target.value); set({ date: on(date), time: v ? clock((v - 1) * 30) : null }); }} /></label>
  );
  const card = (i: ActiveClosure, day: string | null) => <ClosureItem key={i.closure.id} now={now} item={i} day={day} open={i.closure.id === selected} onToggle={() => select(i.closure.id === selected ? null : i.closure.id)} />;
  const pad = (whole = false) => { const h = document.querySelector(".map-area")?.clientHeight ?? 0; if (whole && narrow()) return { top: 14, right: 20, left: 20, bottom: Math.round(h * SHEET[snap]) + 16 }; return narrow() ? { top: 64, right: 60, left: 24, bottom: Math.round(h * SHEET[snap === "peek" && selected ? "half" : snap]) + 56 } : { top: 72, right: 64, bottom: until ? 40 : 130, left: wide ? 60 : 24 }; };

  return (
    <div className="map-page" data-snap={snap}>
      <h1 className="sr">{SITE_NAME}封路地圖</h1>
      {/* 地圖上的標籤很多，用鍵盤的人可以直接到清單 */}
      <a className="skip" href="#list" onClick={(e) => { e.preventDefault(); document.getElementById("list")?.focus(); }}>跳過地圖，到封路清單</a>
      <section className="controls" aria-label="日期、縣市和種類" data-open={open || undefined}>
        <div className="bar-row"><Brand /><button type="button" className="chip summary-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><span>{dayText}・{placeText}{cats.length > 0 && `・${cats.length} 種`}</span></button></div>
        <div className="day-row"><strong className="day-now" aria-live="polite">{dayText}</strong>{filtered && <button type="button" className="clear-all" onClick={clearAll}>清除篩選</button>}</div>
        <div className="options">
          <div className="chips quick" role="group" aria-label="日期">{first3.map(day1)}<button type="button" className="chip" data-on={farther || undefined} aria-expanded={more === "date"} onClick={() => setMore(more === "date" ? null : "date")}>更多日期</button></div>
          {more === "date" && <div className="more-dates" role="group" aria-label="更多日期">
            <div className="chips ranges">{others.map(day1)}{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" className="chip" aria-pressed={r === range} onClick={() => setRange(r)}>{SHORT[r]}</button>)}</div>
            <div className="date-pick"><div className="mode" role="group" aria-label="日期方式"><button type="button" className="chip" aria-pressed={!until} onClick={() => setMode(false)}>單日</button><button type="button" className="chip" aria-pressed={!!until} onClick={() => setMode(true)}>區間</button></div>{until ? <>{pickDate("開始日期", date, setDate, HISTORY_START)}<span aria-hidden="true">到</span>{pickDate("結束日期", until, setUntil, date)}</> : pickDate("選擇日期", date, setDate, HISTORY_START)}</div>
          </div>}
          <div className="selects">
            <label><span className="sr">縣市</span><select value={county ?? ""} onChange={(e) => setCounty(e.target.value)}><option value="">全台縣市</option>{REGION_NAMES.map((r) => <optgroup key={r} label={REGION_TEXT[r]}>{REGIONS[r].map((c) => <option key={c} value={c}>{COUNTIES[c]}</option>)}</optgroup>)}</select></label>
            {/* 以前分享的網址可能一次有好幾種，多放一個選項顯示 */}
            <label><span className="sr">種類</span><select value={cats.join()} onChange={(e) => set({ type: e.target.value || null })}><option value="">全部種類</option>{cats.length > 1 && <option value={cats.join()}>{cats.map((c) => CATEGORY[c]).join("、")}</option>}{(Object.keys(CATEGORY) as Category[]).map((c) => <option key={c} value={c}>{CATEGORY[c]}</option>)}</select></label>
          </div>
          {!until && slider("in-controls")}
          <button type="button" className="button done" onClick={() => setOpen(false)}>完成</button>
        </div>
        {tooOld && <p className="warn">最早只能查到 {longDate(HISTORY_START)}，已改為顯示今天。</p>}
        {past && <p className="history"><b>歷史資料</b>　可能不完整</p>}
      </section>
      <div className="map-area">
        {/* 清單先出現，才下載地圖程式，慢的網路才不會互搶 */}
        {!mapOn ? <div className="map"><p className="map-problem">地圖載入中</p></div> : <ClosureMap items={shown} live={alerts} selected={selected} onSelect={select} focus={selected} area={area} pad={pad} place={place} centerRef={center} label="封路地圖" counties={!county} day={until ? null : date} now={now} />}
        <PlaceSearch county={county} near={() => center.current?.()} onPick={goTo} onClear={() => setPlace(null)} />
        <button type="button" className="locate" aria-label="我的位置" title="我的位置（只在你的瀏覽器使用）" onClick={locate}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" strokeWidth="2" /></svg></button>
        {locating && <p className="map-note" role="status">{locating}</p>}
        <details className="legend" open={wide}><summary>圖例</summary><ul>
          {RIDES.map((r) => <li key={r}><span className="key">{r !== "open" && <Sign ride={r} />}<i className={`ln ${r}`} aria-hidden="true" /></span>{RIDE[r].text}</li>)}
          <li><span className="key"><Sign ride="unknown" hollow /><i className="ln dash" aria-hidden="true" /></span>推測或未確認</li>
          <li><span className="key"><i className="ln live" aria-hidden="true" /></span>紫邊：即時封閉</li>
          {alerts.length > 0 && <li><span className="key"><i className="warn-sign" aria-hidden="true">▲</i></span>坍方通報，大約位置</li>}</ul></details>
        {!until && slider("on-map")}
      </div>
      <section className="panel" id="list" tabIndex={-1} aria-label="封路清單">
        <SheetHandle snap={snap} setSnap={setSnap} />
        <div className="panel-scroll" ref={list}>
          <Stale now={now} />
          {isToday && roads && live?.roads.state === "unavailable" && <RoadsGone />}
          {roads && still.length > 0 && <div className="warn" role="status"><p><b>現在的省道即時封閉，公告到這一天還沒解除：</b></p><ul className="still">{still.map((c) => <li key={c.id}>{c.title}（到 {shortDate(isoDate(c.windows[0]!.end))} {c.windows[0]!.end.slice(11, 16)}）</li>)}</ul><button type="button" className="chip" onClick={() => setDate(today)}>看今天的封路</button></div>}
          {data.state === "loading" && <p className="count" role="status">{params.size === 0 && !county ? FIRST_TEXT : "載入封路資料"}</p>}
          {data.state === "error" && <div className="warn" role="alert"><p>封路資料載入失敗，目前無法判斷有沒有封路。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>}
          {data.state === "ready" && <p className="count" role="status">{items.length ? `${spanText || (isToday ? "今天" : `${shortDate(date)} `)}${placeText}查到 ${items.length} 項封路${until || minute === null ? "" : `（${clock(minute)}）`}` : cats.length || (!until && minute !== null) ? "這個篩選條件下沒有查到封路" : noRecord ? (until ? "沒有這段期間的紀錄" : "沒有這天的紀錄") : `${spanText || (isToday ? "今天" : shortDate(date))}${placeText}沒有查到已公告的封路`}</p>}
          {county ? <p className="level"><b>{LEVEL_NAME[levelOf(county, reach)]}</b>{levelText(county, reach)}{data.state === "ready" && !items.length && !noRecord && <span>{emptyText(county, reach)}</span>}</p>
            : <p className="level">{data.state === "ready" && !items.length && !noRecord && <span>沒有查到不代表沒有封路。</span>}各縣市的資料完整程度不同，<Link href="/about#coverage" prefetch={false}>看各縣市收錄情況</Link></p>}
          {isToday && (roads || cats.includes("floodgate")) && <LiveRoads compact now={now} live={live} listed={liveCount} items={alerts} day={date} selected={selected} onSelect={select} roads={roads} gates={!cats.length || cats.includes("floodgate")} />}
          <Hint />
          {/* 等級和即時狀況的位置載入前後都一樣，畫面才不會跳 */}
          {data.state === "loading" && params.size === 0 && !county && <FirstList first={first} />}
          {data.state === "error" && main.length > 0 && <ul className="items">{main.map((i) => card(i, until ? null : date))}</ul>}
          {data.state === "ready" && <>
            {split ? <>
              <h2 className="span-head">今天和未來 7 天<small>{split.soon.length ? `${split.soon.length} 項` : "沒有查到已公告的封路"}</small></h2>
              <ul className="items">{split.soon.map((i) => card(i, null))}</ul>
              {split.rest.length > 0 && <><h2 className="span-head">之後<small>{split.rest.length} 項</small></h2><ul className="items">{split.rest.map((i) => card(i, null))}</ul></>}
            </> : <ul className="items">{main.map((i) => card(i, until ? null : date))}</ul>}
            {!items.length && <NextStep filtered={cats.length > 0 || (!until && minute !== null)} old={noRecord} county={!!county} clear={clearAll} />}
            {long.length > 0 && <details className="group" open={long.some((i) => i.closure.id === selected) || undefined}><summary>長期施工和常態管制 {long.length} 項{longShut > 0 && `，其中 ${longShut} 項不能騎`}</summary><ul className="items">{long.map((i) => card(i, until ? null : date))}</ul></details>}
            {hasLater && <button type="button" className="later" aria-expanded={showLater} onClick={() => setOpenSpan(showLater ? "" : span)}>{showLater ? "收起未來封路路段" : "查看未來封路路段"}</button>}
            {showLater && <section aria-label="未來封路路段">
              {future.state === "loading" && <p role="status">載入未來的封路</p>}
              {future.state === "error" && <div className="warn" role="alert"><p>未來的封路載入失敗。</p><button type="button" className="chip" onClick={future.retry}>重新載入</button></div>}
              {future.state === "ready" && <><p className="count">{shortDate(end)} 之後查到 {later.length} 項封路</p><ul className="items">{later.map((i) => card(i, null))}</ul></>}
            </section>}
          </>}
          <div className="foot"><Updated updatedAt={index.state === "ready" ? index.data.updatedAt : null} /><FootLinks /></div>
        </div>
      </section>
    </div>
  );
}

/** 沒有結果時說明原因和下一步 */
const NextStep = ({ filtered, old, county, clear }: { filtered: boolean; old: boolean; county: boolean; clear: () => void }) => <div className="next-step">
  <p>{filtered ? "可能是種類或時間選得太窄。" : old ? "那時候還沒有開始收集，所以沒有資料。" : "可能真的沒有，也可能還沒公告或沒有收錄到。"}</p>
  <p>{(filtered || old || county) && <button type="button" className="chip" onClick={clear}>{filtered ? "清除篩選" : "看全台接下來半年"}</button>}{!old && <a href="https://168.thb.gov.tw/" target="_blank" rel="noopener noreferrer">查公路局路況</a>}</p></div>;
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
