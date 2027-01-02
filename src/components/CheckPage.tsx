"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Kind, Result } from "../lib/check.ts";
import { checkClient, type CheckClient, type Failed } from "../lib/check-client.ts";
import { CHECK } from "../lib/check-config.ts";
import { liveNear } from "../lib/check-live.ts";
import { mergeLive, notSure } from "../lib/live-closure.ts";
import { shareText } from "../lib/check-share.ts";
import { loadClosures, loadEvents, loadIndex, useLive, useLoad, useNow } from "../lib/client.ts";
import { accessText, LIVE_NOTE } from "../lib/closures.ts";
import { HISTORY_START } from "../lib/config.ts";
import { COUNTIES, regionOf, type CountyCode } from "../lib/counties.ts";
import { LEVEL_NAME, levelOf, levelText } from "../lib/coverage-levels.ts";
import { useReach } from "./Coverage.tsx";
import { isAging, liveOn, type LiveItem } from "../lib/live-types.ts";
import { ms } from "../lib/time.ts";
import { NoRadio, RoadsGone, THB } from "./LiveRoads.tsx";
import type { LngLat } from "../lib/gpx.ts";
import { rideOfSegment, worst, type Ride } from "../lib/ride.ts";
import { pastFor } from "../lib/past.ts";
import { addDays, isDate, isoDate, longDate, shortDate, toIso, today as todayOf, windowText } from "../lib/time.ts";
import type { GroupView, RouteInfo } from "../workers/check.worker.ts";
import { BestStart } from "./BestStart.tsx";
import { Sources } from "./ClosureItem.tsx";
import { FootLinks } from "./Foot.tsx";
import { ShareButton } from "./ShareButton.tsx";

const RouteMap = dynamic(() => import("./RouteMap.tsx").then((m) => m.RouteMap), { ssr: false, loading: () => <div className="map"><p className="map-problem">地圖載入中</p></div> });
const RESULT: Record<Result, string> = { hit: "會遇到", confirm: "請確認", clear: "時間錯開" };
const KIND: Record<Kind, string> = { along: "沿著封路騎", crossing: "橫越封路，可能過不去", parallel: "和封路平行", near: "從封路旁邊經過", area: "進入管制區" };
const km = (m: number) => (m / 1000).toFixed(1);
const span = (s: { fromM: number; toM: number }) => (km(s.fromM) === km(s.toM) ? `第 ${km(s.fromM)} 公里` : `第 ${km(s.fromM)} 到 ${km(s.toM)} 公里`);
/** 經過時間；不是出發當天時加上日期 */
const clockOn = (t: number, day: string) => { const s = toIso(t), d = s.slice(0, 10); return (d === day ? "" : shortDate(d) + " ") + s.slice(11, 16); };
const between = (g: { passFrom: number; passTo: number }, day: string) => { const a = clockOn(g.passFrom, day), b = clockOn(g.passTo, day); return a === b ? a : `${a} 到 ${b}`; };

function useWorker(): CheckClient {
  const [client] = useState(() => checkClient(() => new Worker(new URL("../workers/check.worker.ts", import.meta.url), { type: "module" })));
  useEffect(() => () => client.dispose(), [client]);
  return client;
}
/** 失敗原因，可能是暫時的就附上再試一次 */
const Failure = ({ why, again }: { why: Failed; again: () => void }) => <div className="warn" role="alert"><p>{why.error}</p>{why.retry && <button type="button" className="chip" onClick={again}>再試一次</button>}</div>;

/** 使用者的檔案，或範例路線 */
type Pick = { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer>; sample?: boolean };
const SAMPLE: Pick = { name: "範例路線", size: 0, sample: true, arrayBuffer: async () => { const r = await fetch("/sample-route.gpx"); if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); } };

export function CheckPage() {
  const now = useNow();
  return now === null ? <div className="page"><h1>路線檢查</h1><p className="muted">載入中</p></div> : <Loaded now={now} today={todayOf(now)} />;
}

function Loaded({ now, today }: { now: number; today: string }) {
  const client = useWorker(), latest = useRef(0), last = useRef<Pick | undefined>(undefined);
  const [route, setRoute] = useState<{ info: RouteInfo; label: string; n: number; sample: boolean } | null>(null), [reading, setReading] = useState(false), [error, setError] = useState<Failed | null>(null);
  const [date, setDate] = useState(today), [time, setTime] = useState("07:00"), [speed, setSpeed] = useState<string>(String(CHECK.defaultSpeedKmh));
  const [over, setOver] = useState(false);
  // 趁使用者還在選檔時先載入地圖程式，結果出來時才不會卡一下
  useEffect(() => { const t = setTimeout(() => { void import("./RouteMap.tsx"); void import("maplibre-gl"); }, 800); return () => clearTimeout(t); }, []);

  const open = async (file: Pick | undefined) => {
    if (!file) return;
    const n = ++latest.current; last.current = file;
    setError(null); setReading(true);
    const reply = file.size > CHECK.maxBytes ? { error: "檔案超過 10 MB，請先縮小或分成幾個檔案。", retry: false } : await client.load(() => file.arrayBuffer());
    if (n !== latest.current || reply === "stale") return; // 使用者已經又選了別的檔案
    setReading(false);
    if ("route" in reply) setRoute({ info: reply.route, label: reply.route.name ?? file.name, n, sample: !!file.sample }); else { setRoute(null); setError(reply); }
  };
  const drop = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); },
  };
  // 不設 accept：iOS 可能不認得 .gpx 而讓檔案變灰。選錯時由解析器說明。
  const picker = (text: string, className: string) => <label className={className}>{text}<input className="sr" type="file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>;

  const v = Number(speed), speedOk = speed.trim() !== "" && v >= 5 && v <= 60, dateOk = isDate(date) && date >= HISTORY_START, timeOk = /^\d\d:\d\d$/.test(time);
  const problem = !dateOk ? `請選擇 ${longDate(HISTORY_START)}以後的日期。` : !timeOk ? "請填出發時間。" : !speedOk ? "均速請填 5 到 60 之間的數字。" : null;
  const form = <>
    <div className="opts">
      <label>日期<input type="date" value={date} min={HISTORY_START} onChange={(e) => setDate(e.target.value)} /></label>
      <label>出發<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <label className="speed">均速 km/h<input type="number" inputMode="decimal" min={5} max={60} step="any" value={speed} onChange={(e) => setSpeed(e.target.value)} /></label>
    </div>
    {problem && <p className="warn" role="alert">{problem}</p>}
  </>;
  const privacy = <p className="muted">GPX 只在你的瀏覽器裡處理，不會上傳。底圖會依你看的位置向 OpenFreeMap 載入，對方可能知道你在看哪一帶。</p>;
  const failed = error && <Failure why={error} again={() => void open(last.current)} />;

  if (!route) return (
    <div className="page prose check-start"><h1>路線檢查</h1><p>看你的路線會在第幾公里、幾點遇到封路。</p>
      <div className="drop" data-over={over || undefined} {...drop}>{reading ? <p role="status">讀取檔案中</p> : <>{picker("選擇 GPX 檔", "button file-button")}<p className="muted">或把檔案拖到這裡。上限 10 MB</p><button type="button" className="chip" onClick={() => void open(SAMPLE)}>沒有檔案？看範例路線</button></>}</div>
      {failed}{form}
      <details className="how"><summary>怎麼拿到 GPX 檔</summary><ul>
        <li><b>Strava</b>：用電腦開網站，在自己的活動頁按「⋯」，選 Export GPX（匯出 GPX）。<a href="https://support.strava.com/en-us/articles/15401919-how-do-i-export-my-strava-data" target="_blank" rel="noopener noreferrer">官方說明</a></li>
        <li><b>Garmin Connect</b>：用電腦開網站，打開活動，按右上角齒輪，選 Export to GPX（匯出為 GPX）。<a href="https://support.garmin.com/en-US/?faq=W1TvTPW8JZ6LfJSfK512Q8" target="_blank" rel="noopener noreferrer">官方說明</a></li>
        <li><b>Komoot</b>：打開自己存的路線，選 Download GPX file（下載 GPX 檔）。起點所在的地區要先解鎖。<a href="https://support.komoot.com/hc/en-us/articles/10115477099674-Export-and-import-Routes-and-Activities" target="_blank" rel="noopener noreferrer">官方說明</a></li>
      </ul></details>{privacy}
    </div>
  );
  return <Results key={route.n} client={client} info={route.info} now={now} today={today} date={date} time={time} start={problem ? null : Date.parse(`${date}T${time}:00+08:00`)} speedKmh={v} drop={drop} onPick={(d, t) => { setDate(d); setTime(t); }}
    header={<><div className="file"><span><b>{route.sample && "範例："}{route.label.replace(/^範例路線：/, "")}</b><small>{km(route.info.totalM)} 公里</small></span>{picker(reading ? "讀取中" : "換檔案", "chip file-button")}</div>{failed}{form}</>} footer={privacy} />;
}

type ResultsProps = { client: CheckClient; info: RouteInfo; now: number; today: string; date: string; time: string; onPick: (date: string, time: string) => void; start: number | null; speedKmh: number; header: React.ReactNode; footer: React.ReactNode; drop: React.HTMLAttributes<HTMLDivElement> };
const NO_GROUPS: GroupView[] = [], NO_ITEMS: LiveItem[] = [];
function Results({ client, info, now, today, date, time, onPick, start, speedKmh, header, footer, drop }: ResultsProps) {
  const end = start === null ? null : start + (info.totalM / 1000 / speedKmh) * 3600_000;
  // 緩衝時間可能跨到前後一天，跨月時兩個月的檔案都要載入
  const m0 = start === null ? "" : addDays(isoDate(toIso(start)), -1).slice(0, 7), m1 = start === null || end === null ? "" : addDays(isoDate(toIso(end + (end - start) * CHECK.bufferRatio)), 1).slice(0, 7);
  // 只載入路線經過的區域
  const regions = useMemo(() => [...new Set(info.counties.map((c) => regionOf(c.code)))], [info]);
  const key = `${m0}~${m1}@${regions.join()}`, data = useLoad(key, () => (m0 ? loadClosures(m0, m1, regions) : Promise.resolve([]))), index = useLoad("index", loadIndex);
  // 省道即時封閉：今天以後的日期都要看，因為常常封到隔天早上。還在等即時資料時先不下結論，抓不到才照樣比對並提醒
  const ahead = date >= today, live = useLive(ahead, now), liveReady = !ahead || live !== null, roadItems = live?.roads.state === "ok" ? live.roads.items : NO_ITEMS;
  // 內容沒變就不重新比對
  const liveKey = roadItems.map((i) => [i.id, i.start, i.end, i.updatedAt].join()).join(";"), [kept, keep] = useState({ key: "", items: NO_ITEMS }); if (kept.key !== liveKey) keep({ key: liveKey, items: roadItems });
  const loaded = data.state === "ready" ? data.data : null, closures = useMemo(() => (loaded && liveReady ? mergeLive(loaded, kept.items, start ?? 0) : null), [loaded, liveReady, kept, start]);
  const events = useLoad(`events@${m0}~${m1}`, () => (m0 ? loadEvents((m) => m >= m0 && m <= m1) : Promise.resolve([])));
  const past = events.state === "ready" && end !== null ? pastFor(events.data, date, isoDate(toIso(end)), info.counties.map((c) => c.code)) : [];

  const [done, setDone] = useState<{ key: string; groups: GroupView[]; error?: Failed } | null>(null), [tries, setTries] = useState(0);
  const dataKey = `${key}|${kept.key}`, want = `${dataKey}|${start}|${speedKmh}|${tries}`;
  useEffect(() => {
    if (!closures || start === null) return;
    let live = true;
    void client.ask({ type: "check", key: dataKey + closures.length, closures, options: { start, speedKmh } }).then((r) => { if (live && r !== "stale") setDone("groups" in r ? { key: want, groups: r.groups } : { key: want, groups: [], error: r }); });
    return () => { live = false; };
  }, [client, closures, dataKey, start, speedKmh, want]);
  const result = done?.key === want ? done : null, groups = result?.groups ?? NO_GROUPS;
  const shown = useMemo(() => groups.filter((g) => g.result !== "clear"), [groups]), clear = groups.filter((g) => g.result === "clear");
  const [focus, setFocus] = useState<{ lines: LngLat[][]; from: GroupView[] } | null>(null);
  const look = (lines: LngLat[][]) => setFocus({ lines, from: groups });
  const list = useRef<HTMLDivElement>(null), [finder, setFinder] = useState(false);
  const byId = useMemo(() => new Map(closures?.map((c) => [c.id, c])), [closures]);
  /** 每一組的顏色：經過的路段裡最嚴重的結論 */
  const rides = useMemo(() => shown.map((g): Ride => { const c = byId.get(g.closureId); return c ? worst(g.items.map((e) => rideOfSegment({ bicycleAccess: c.segments[e.segmentIndex]!.bicycleAccess ?? c.bicycleAccess }))) : "unknown"; }), [shown, byId]);
  const isToday = date === today, nearby = useMemo(() => (isToday && live?.radio.state === "ok" ? liveNear(info.pieces, liveOn(live.radio.items, date, null, now)) : []), [live, info, date, now, isToday]);
  // 換算不出路段的：時間可能碰到，就要提醒
  const unsure = useMemo(() => (start === null || end === null ? [] : notSure(info.pieces, kept.items.filter((i) => i.end !== null && ms(i.start) <= end + 3600_000 && ms(i.end) + (i.reopen ? 12 : 1) * 3600_000 >= start))), [info, kept, start, end]);
  const soon = date <= addDays(today, 1), gone = ahead && soon && live?.roads.state === "unavailable", aging = !!live && isAging(live.radio, now);
  const reach = useReach(), weak = info.counties.filter((c) => levelOf(c.code, reach) !== "full").map((c) => COUNTIES[c.code as CountyCode]), incomplete = weak.length ? `${weak.join("、")}的封路資料不完整，可能有封路沒有算進來。` : null;
  const text = shareText({ date, time, groups, closures: closures ?? [], updatedAt: index.state === "ready" ? index.data.updatedAt : null });

  const card = (g: GroupView, n: number | null) => {
    const c = byId.get(g.closureId); if (!c) return null;
    const one = g.items.length === 1 ? g.items[0]! : null, approximate = g.items.some((e) => c.segments[e.segmentIndex]!.extent === "approximate");
    return (
      <li key={`${g.closureId}-${g.result}-${g.fromM}`} className={`conflict ${g.result}`} id={n === null ? undefined : `conflict-${n}`}>
        <h3><button type="button" onClick={() => look(g.lines)}><span className="line1">{n !== null && <span className={`no ${g.result} ${rides[n - 1]}`}>{n}</span>}<b>{RESULT[g.result]}</b> {span(g)}{c.verification === "live" && <em className="tag-live">即時</em>}</span><span className="title">{c.title}</span></button></h3>
        <p>你大約 {between(g, date)} 經過{one ? `，封閉 ${one.windows.map((w) => windowText(w, date)).join("、")}` : `，共 ${g.items.length} 個路段`}</p>
        {one && <p>{c.segments[one.segmentIndex]!.name}：{KIND[one.kind]}</p>}
        {c.verification === "live" && <p className="shut">{LIVE_NOTE}<small>即時資料，未經人工確認。</small></p>}
        {g.result === "hit" && <p>{c.verification === "live" && "自行車規定："}{[...new Set(g.items.map((e) => accessText(c, c.segments[e.segmentIndex]!.bicycleAccess ?? c.bicycleAccess)))].join("、")}</p>}
        {g.reasons.length > 0 && <ul className="why">{g.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        {approximate && <p className="muted">部分位置是概略範圍，實際可能較短。</p>}
        {!one && <details><summary>各路段</summary><ul className="legs">{g.items.map((e, i) => <li key={e.fromM + "-" + e.segmentIndex}>
          <button type="button" onClick={() => look([g.lines[i]!])}>{span(e)}　{c.segments[e.segmentIndex]!.name}</button>
          <span>{clockOn(e.passFrom, date)} 經過，封閉 {e.windows.map((w) => windowText(w, date)).join("、")}</span>
          {[e.kind === "along" ? "" : KIND[e.kind], ...e.reasons.filter((r) => !g.reasons.includes(r))].filter(Boolean).map((r) => <small key={r}>{r}</small>)}</li>)}</ul></details>}
        <Sources list={c.sources} />
      </li>
    );
  };
  const count = (r: Result) => groups.filter((g) => g.result === r).length;
  const allOutside = info.outside.length === 1 && info.outside[0]!.fromM === 0 && info.outside[0]!.toM >= info.totalM - 1;

  return (
    <div className="check-page" {...drop}>
      <h1 className="sr">路線檢查</h1>
      <div className="map-area"><RouteMap route={info} shown={shown} rides={rides} focus={focus?.from === groups ? focus : null} onSelect={(i) => { look(shown[i]!.lines); const el = document.getElementById(`conflict-${i + 1}`), box = list.current; if (el && box) box.scrollTo({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8 }); }} /></div>
      <div className="check-panel" ref={list}>
        <section className="setup" aria-label="路線和出發時間">{header}</section>
        <section className="outcome" aria-label="檢查結果">
          {start === null ? null : data.state === "error" ? <div className="warn" role="alert"><p>封路資料載入失敗，目前無法判斷會不會遇到封路。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>
            : result?.error ? <Failure why={result.error} again={() => setTries(tries + 1)} /> : !result ? <p role="status">比對中</p> : <>
              {gone && <RoadsGone />}
              {unsure.length > 0 && <div className="warn" role="alert"><p><b>這條路有即時封閉，無法確認是否在你的路段</b></p><ul>{unsure.map((i) => <li key={i.id}>{i.title}，{windowText({ start: i.start, end: i.end! }, date)}{i.reopen && "，之後看路況決定是否開放"}</li>)}</ul><p>出發前請查<a href={THB} target="_blank" rel="noopener noreferrer">公路局路況</a>。</p></div>}
              <div role="status" className="summary">
                {shown.length > 0 ? <p className="sum">{(["hit", "confirm", "clear"] as const).filter(count).map((r) => <span key={r} className={r}><b>{count(r)}</b> {RESULT[r]}</span>)}</p>
                  : allOutside ? <p className="none">這條路線都在台灣的縣市範圍外，沒有封路資料可以檢查</p>
                  : <><p className="none">{clear.length ? "依預估時間，沒有查到經過時會封閉的路段" : unsure.length ? "除了上面的即時封閉，沒有查到其他封路" : "目前沒有查到已公告的封路"}</p><p>沒有查到不代表沒有封路，出發前請再確認主管機關公告。</p></>}
              </div>
              {isToday && (nearby.length > 0 ? <div className="live-box"><h2>路線附近有坍方通報</h2><ul>{nearby.map((n) => <li key={n.item.id}>第 {km(n.atM)} 公里附近：{n.item.title}{n.item.kind && `（${n.item.kind}）`}</li>)}</ul><p className="muted">通報只給大約位置，不是封閉範圍，也沒有算進上面的數量。{aging && "其中警廣的資料可能已過時。"}</p></div> : aging ? <p className="notice-line">警廣的坍方通報可能已過時，不代表路上沒有坍方或封閉。</p> : live?.radio.state === "unavailable" ? <NoRadio /> : null)}
              <ul className="route-counties" aria-label="經過的縣市和資料完整程度">{info.counties.map((c) => { return <li key={c.code}><b>{COUNTIES[c.code]}</b> {km(c.meters)} 公里<small>{LEVEL_NAME[levelOf(c.code, reach)]}：{levelText(c.code, reach)}</small></li>; })}</ul>
              {!allOutside && info.outside.map((o) => <p key={o.fromM} className="notice-line">{span(o)}在海上或台灣以外，沒有封路資料。</p>)}
              {info.gaps.map((g) => <p key={g.atM} className="notice-line">第 {km(g.atM)} 公里處軌跡中斷，直線距離約 {g.meters < 1000 ? `${Math.round(g.meters)} 公尺` : `${km(g.meters)} 公里`}，這段沒有檢查，也沒有算進里程和時間。</p>)}
              {info.notices.map((t) => <p key={t} className="notice-line">{t}</p>)}
              {date < today && <p className="history"><b>歷史資料</b>　可能不完整</p>}
              {groups.length > 0 && <h2 className="sr">檢查結果</h2>}
              {shown.length > 0 && <ol className="conflicts">{shown.map((g, i) => card(g, i + 1))}</ol>}
              {clear.length > 0 && <details className="clear"><summary>時間錯開 {clear.length} 項（預估經過時沒有封閉）</summary><ol className="conflicts">{clear.map((g) => card(g, null))}</ol></details>}
              {past.length > 0 && <section className="past" aria-labelledby="past"><h2 id="past">往年參考</h2><p className="muted">這幾場活動今年還沒公告封路。以下是往年的情形，沒有算進上面的結果。</p><ul>{past.map((e) => <li key={e.id}><b>{e.name}</b>（{e.venue.city}，{shortDate(e.startDate)}{e.endDate && ` 到 ${shortDate(e.endDate)}`}）{e.pastClosures!.map((p) => <p key={p.year}>{p.year} 年曾封閉：{p.text}。<a href={p.source.url} target="_blank" rel="noopener noreferrer">來源：{p.source.name}</a></p>)}</li>)}</ul></section>}
              {end !== null && <p className="muted">預估 {clockOn(end, date)} 騎完，以均速計算，沒有算休息。{index.state === "ready" && index.data.updatedAt && `封路資料更新：${longDate(isoDate(index.data.updatedAt))}`}</p>}
              <details className="share-box"><summary>分享結果</summary><p className="muted">只會分享下面這段文字，不包含你的 GPX、檔名、座標或起終點。</p><pre>{text}</pre><ShareButton title="路線檢查" text={text} label="分享這段文字" /></details>
            </>}
          {start !== null && !allOutside && <details className="finder" onToggle={(e) => setFinder(e.currentTarget.open)}><summary>找最好的出發時間</summary>{finder && <BestStart client={client} live={kept.items} regions={regions} today={today} speedKmh={speedKmh} totalM={info.totalM} incomplete={incomplete} picked={start} onPick={onPick} />}</details>}
        </section>
        {footer}
        <FootLinks />
      </div>
    </div>
  );
}
