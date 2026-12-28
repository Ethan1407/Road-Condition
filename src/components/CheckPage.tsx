"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Kind, Result } from "../lib/check.ts";
import { CHECK } from "../lib/check-config.ts";
import { loadClosures, loadIndex, useLoad, useNow } from "../lib/client.ts";
import { HISTORY_START } from "../lib/config.ts";
import type { LngLat } from "../lib/gpx.ts";
import type { Closure } from "../lib/schema.ts";
import { addDays, isDate, isoDate, longDate, shortDate, toIso, today as todayOf, windowText } from "../lib/time.ts";
import type { GroupView, Reply, Request, RouteInfo } from "../workers/check.worker.ts";

const RouteMap = dynamic(() => import("./RouteMap.tsx").then((m) => m.RouteMap), { ssr: false, loading: () => <div className="map"><p className="map-problem">地圖載入中</p></div> });
const RESULT: Record<Result, string> = { hit: "會遇到", confirm: "請確認", clear: "時間錯開" };
const KIND: Record<Kind, string> = { along: "沿著封路騎", crossing: "橫越封路，可能過不去", parallel: "和封路平行", near: "從封路旁邊經過", area: "進入管制區" };
const km = (m: number) => (m / 1000).toFixed(1);
const span = (s: { fromM: number; toM: number }) => (km(s.fromM) === km(s.toM) ? `第 ${km(s.fromM)} 公里` : `第 ${km(s.fromM)} 到 ${km(s.toM)} 公里`);
/** 經過時間；不是出發當天時加上日期 */
const clockOn = (t: number, day: string) => { const s = toIso(t), d = s.slice(0, 10); return (d === day ? "" : shortDate(d) + " ") + s.slice(11, 16); };
const between = (g: { passFrom: number; passTo: number }, day: string) => { const a = clockOn(g.passFrom, day), b = clockOn(g.passTo, day); return a === b ? a : `${a} 到 ${b}`; };

type Send = (m: { type: "load"; bytes: ArrayBuffer } | { type: "check"; closures: Closure[]; options: { start: number; speedKmh: number } }) => Promise<Reply>;
function useWorker(): Send {
  const worker = useRef<Worker | null>(null), waiting = useRef(new Map<number, (r: Reply) => void>()), next = useRef(0);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);
  return useCallback((m) => new Promise((resolve) => {
    const id = ++next.current, calls = waiting.current;
    calls.set(id, resolve);
    const fail = () => { for (const [k, done] of calls) done({ id: k, error: "這個瀏覽器無法執行路線檢查，請更新瀏覽器或換一個再試。" }); calls.clear(); worker.current = null; };
    try {
      if (!worker.current) {
        const w = new Worker(new URL("../workers/check.worker.ts", import.meta.url), { type: "module" });
        w.onmessage = (e: MessageEvent<Reply>) => { calls.get(e.data.id)?.(e.data); calls.delete(e.data.id); };
        w.onerror = fail; worker.current = w;
      }
      worker.current.postMessage({ ...m, id } satisfies Request, m.type === "load" ? [m.bytes] : []);
    } catch { fail(); }
  }), []);
}

export function CheckPage() {
  const now = useNow();
  return now === null ? <div className="page"><h1>路線檢查</h1><p className="muted">載入中</p></div> : <Loaded today={todayOf(now)} />;
}

function Loaded({ today }: { today: string }) {
  const send = useWorker(), latest = useRef(0);
  const [route, setRoute] = useState<{ info: RouteInfo; label: string; n: number } | null>(null), [reading, setReading] = useState(false), [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(today), [time, setTime] = useState("07:00"), [speed, setSpeed] = useState<string>(String(CHECK.defaultSpeedKmh));
  const [over, setOver] = useState(false);
  // 趁使用者還在選檔時先載入地圖程式，結果出來時才不會卡一下
  useEffect(() => { const t = setTimeout(() => { void import("./RouteMap.tsx"); void import("maplibre-gl"); }, 800); return () => clearTimeout(t); }, []);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const n = ++latest.current;
    setError(null); setReading(true);
    let reply: Reply;
    if (file.size > CHECK.maxBytes) reply = { id: 0, error: "檔案超過 10 MB，請先縮小或分成幾個檔案。" };
    else try { reply = await send({ type: "load", bytes: await file.arrayBuffer() }); } catch { reply = { id: 0, error: "無法讀取這個檔案，請重新選擇。" }; }
    if (n !== latest.current) return; // 使用者已經又選了別的檔案
    setReading(false);
    if ("route" in reply) setRoute({ info: reply.route, label: reply.route.name ?? file.name, n }); else { setRoute(null); setError("error" in reply ? reply.error : "無法讀取這個檔案。"); }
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
  const failed = error && <p className="warn" role="alert">{error}</p>;

  if (!route) return (
    <div className="page prose check-start"><h1>路線檢查</h1><p>看你的路線會在第幾公里、幾點遇到封路。</p>
      <div className="drop" data-over={over || undefined} {...drop}>{reading ? <p role="status">讀取檔案中</p> : <>{picker("選擇 GPX 檔", "button file-button")}<p className="muted">或把檔案拖到這裡。上限 10 MB</p></>}</div>
      {failed}{form}{privacy}
    </div>
  );
  return <Results key={route.n} send={send} info={route.info} today={today} date={date} start={problem ? null : Date.parse(`${date}T${time}:00+08:00`)} speedKmh={v} drop={drop}
    header={<><div className="file"><span><b>{route.label}</b><small>{km(route.info.totalM)} 公里</small></span>{picker(reading ? "讀取中" : "換檔案", "chip file-button")}</div>{failed}{form}</>} footer={privacy} />;
}

type ResultsProps = { send: Send; info: RouteInfo; today: string; date: string; start: number | null; speedKmh: number; header: React.ReactNode; footer: React.ReactNode; drop: React.HTMLAttributes<HTMLDivElement> };
const NO_GROUPS: GroupView[] = [];
function Results({ send, info, today, date, start, speedKmh, header, footer, drop }: ResultsProps) {
  const end = start === null ? null : start + (info.totalM / 1000 / speedKmh) * 3600_000;
  // 緩衝時間可能跨到前後一天，跨月時兩個月的檔案都要載入
  const months: string[] = [];
  if (start !== null && end !== null) for (let d = addDays(isoDate(toIso(start)), -1), last = addDays(isoDate(toIso(end + (end - start) * CHECK.bufferRatio)), 1); d <= last; d = addDays(d, 1)) if (!months.includes(d.slice(0, 7))) months.push(d.slice(0, 7));
  const key = months.join(), data = useLoad(key, async () => [...new Map((await Promise.all(months.map(loadClosures))).flat().map((c) => [c.id, c])).values()]), index = useLoad("index", loadIndex);
  const closures = data.state === "ready" ? data.data : null;

  const [done, setDone] = useState<{ key: string; groups: GroupView[]; error?: string } | null>(null);
  const want = `${key}|${start}|${speedKmh}`;
  useEffect(() => {
    if (!closures || start === null) return;
    let live = true;
    void send({ type: "check", closures, options: { start, speedKmh } }).then((r) => { if (live) setDone("groups" in r ? { key: want, groups: r.groups } : { key: want, groups: [], error: "error" in r ? r.error : "檢查失敗" }); });
    return () => { live = false; };
  }, [send, closures, start, speedKmh, want]);
  const result = done?.key === want ? done : null, groups = result?.groups ?? NO_GROUPS;
  const shown = useMemo(() => groups.filter((g) => g.result !== "clear"), [groups]), clear = groups.filter((g) => g.result === "clear");
  const [focus, setFocus] = useState<{ lines: LngLat[][]; from: GroupView[] } | null>(null);
  const look = (lines: LngLat[][]) => setFocus({ lines, from: groups });
  const list = useRef<HTMLDivElement>(null);
  const byId = new Map(closures?.map((c) => [c.id, c]));

  const card = (g: GroupView, n: number | null) => {
    const c = byId.get(g.closureId); if (!c) return null;
    const one = g.items.length === 1 ? g.items[0]! : null, approximate = g.items.some((e) => c.segments[e.segmentIndex]!.extent === "approximate");
    return (
      <li key={`${g.closureId}-${g.result}-${g.fromM}`} className={`conflict ${g.result}`} id={n === null ? undefined : `conflict-${n}`}>
        <h3><button type="button" onClick={() => look(g.lines)}><span className="line1">{n !== null && <span className={`no ${g.result}`}>{n}</span>}<b>{RESULT[g.result]}</b> {span(g)}</span><span className="title">{c.title}</span></button></h3>
        <p>你大約 {between(g, date)} 經過{one ? `，封閉 ${one.windows.map((w) => windowText(w, date)).join("、")}` : `，共 ${g.items.length} 個路段`}</p>
        {one && <p>{c.segments[one.segmentIndex]!.name}：{KIND[one.kind]}</p>}
        {g.result === "hit" && <p>公告寫明自行車不能通行</p>}
        {g.reasons.length > 0 && <ul className="why">{g.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        {approximate && <p className="muted">部分位置是概略範圍，實際可能較短。</p>}
        {!one && <details><summary>各路段</summary><ul className="legs">{g.items.map((e, i) => <li key={e.fromM + "-" + e.segmentIndex}>
          <button type="button" onClick={() => look([g.lines[i]!])}>{span(e)}　{c.segments[e.segmentIndex]!.name}</button>
          <span>{clockOn(e.passFrom, date)} 經過，封閉 {e.windows.map((w) => windowText(w, date)).join("、")}</span>
          {[e.kind === "along" ? "" : KIND[e.kind], ...e.reasons.filter((r) => !g.reasons.includes(r))].filter(Boolean).map((r) => <small key={r}>{r}</small>)}</li>)}</ul></details>}
        <p className="links">{c.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">原始公告：{s.name}</a>)}</p>
      </li>
    );
  };
  const count = (r: Result) => groups.filter((g) => g.result === r).length;
  const allOutside = info.outside.length === 1 && info.outside[0]!.fromM === 0 && info.outside[0]!.toM >= info.totalM - 1;

  return (
    <div className="check-page" {...drop}>
      <h1 className="sr">路線檢查</h1>
      <div className="map-area"><RouteMap route={info} shown={shown} focus={focus?.from === groups ? focus : null} onSelect={(i) => { look(shown[i]!.lines); const el = document.getElementById(`conflict-${i + 1}`), box = list.current; if (el && box) box.scrollTo({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8 }); }} /></div>
      <div className="check-panel" ref={list}>
        <section className="setup" aria-label="路線和出發時間">{header}</section>
        <section className="outcome" aria-label="檢查結果">
          {start === null ? null : data.state === "error" ? <div className="warn" role="alert"><p>封路資料載入失敗，目前無法判斷會不會遇到封路。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>
            : result?.error ? <p className="warn" role="alert">{result.error}</p> : !result ? <p role="status">比對中</p> : <>
              <div role="status" className="summary">
                {shown.length > 0 ? <p className="sum">{(["hit", "confirm", "clear"] as const).filter(count).map((r) => <span key={r} className={r}><b>{count(r)}</b> {RESULT[r]}</span>)}</p>
                  : allOutside ? <p className="none">這條路線都在雙北桃園以外，沒有封路資料可以檢查</p>
                  : <><p className="none">{clear.length ? "依預估時間，沒有查到經過時會封閉的路段" : "目前沒有查到已公告的封路"}</p><p>沒有查到不代表沒有封路，出發前請再確認主管機關公告。</p></>}
              </div>
              {!allOutside && info.outside.map((o) => <p key={o.fromM} className="notice-line">{span(o)}在雙北桃園以外，沒有封路資料。</p>)}
              {info.gaps.map((g) => <p key={g.atM} className="notice-line">第 {km(g.atM)} 公里處軌跡中斷，直線距離約 {g.meters < 1000 ? `${Math.round(g.meters)} 公尺` : `${km(g.meters)} 公里`}，這段沒有檢查，也沒有算進里程和時間。</p>)}
              {info.notices.map((t) => <p key={t} className="notice-line">{t}</p>)}
              {date === today && <p className="notice-line">檢查結果不包含即時的坍方、省道封閉和水門狀態，出發前請到<Link href="/">封路地圖</Link>看今天的即時狀況。</p>}
              {date < today && <p className="history"><b>歷史資料</b>　可能不完整</p>}
              {groups.length > 0 && <h2 className="sr">檢查結果</h2>}
              {shown.length > 0 && <ol className="conflicts">{shown.map((g, i) => card(g, i + 1))}</ol>}
              {clear.length > 0 && <details className="clear"><summary>時間錯開 {clear.length} 項（預估經過時沒有封閉）</summary><ol className="conflicts">{clear.map((g) => card(g, null))}</ol></details>}
              {end !== null && <p className="muted">預估 {clockOn(end, date)} 騎完，以均速計算，沒有算休息。{index.state === "ready" && index.data.updatedAt && `封路資料更新：${longDate(isoDate(index.data.updatedAt))}`}</p>}
            </>}
        </section>
        {footer}
      </div>
    </div>
  );
}
