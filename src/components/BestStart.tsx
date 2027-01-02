"use client";
import { useEffect, useMemo, useState } from "react";
import { rankCells, type Cell } from "../lib/check.ts";
import type { CheckClient, Failed } from "../lib/check-client.ts";
import { loadClosures, useLoad } from "../lib/client.ts";
import type { Region } from "../lib/counties.ts";
import { nextWeekend, weekend } from "../lib/days.ts";
import { mergeLive } from "../lib/live-closure.ts";
import type { LiveItem } from "../lib/live-types.ts";
import { addDays, atMinutes, clock, isDate, shortDate, toIso, weekday, weekdayName } from "../lib/time.ts";

const STEP = 30, half = (t: string) => { const m = /^(\d\d):(\d\d)$/.exec(t); return m ? +m[1]! * 60 + +m[2]! : NaN; };
const what = (c: Cell) => (c.hit || c.confirm ? [c.hit && `${c.hit} 處會遇到`, c.confirm && `${c.confirm} 處請確認`].filter(Boolean).join("、") : "沒有查到會遇到的封路");
/** 比較好幾個出發時間。只列數量和順序，不替使用者下「安全」的結論 */
export function BestStart({ client, live, regions, today, speedKmh, totalM, incomplete, picked, onPick }: { client: CheckClient; /** 省道即時封閉 */ live: LiveItem[]; regions: readonly Region[]; today: string; speedKmh: number; totalM: number; /** 資料不完整的縣市提醒 */ incomplete: string | null; picked: number | null; onPick: (date: string, time: string) => void }) {
  const [w] = useState(() => (weekday(today) === 0 ? nextWeekend(today) : weekend(today))), [from, setFrom] = useState(w.from), [days, setDays] = useState(w.from === w.to ? 1 : 2), [a, setA] = useState("05:00"), [b, setB] = useState("11:00");
  const t0 = half(a), t1 = half(b), bad = !isDate(from) ? "請選擇日期。" : !(t0 <= t1) ? "最晚出發要晚於最早出發。" : null;
  const list = useMemo(() => (bad ? [] : Array.from({ length: days }, (_, i) => addDays(from, i))), [bad, from, days]), times = useMemo(() => { const o: number[] = []; if (!bad) for (let t = t0; t <= t1; t += STEP) o.push(t); return o; }, [bad, t0, t1]);
  const hours = totalM / 1000 / speedKmh, m0 = addDays(list[0] ?? today, -1).slice(0, 7), m1 = addDays(list.at(-1) ?? today, 2 + Math.ceil((hours * 1.3) / 24)).slice(0, 7), key = `${m0}~${m1}@${regions.join()}`;
  const data = useLoad(key, () => loadClosures(m0, m1, regions)), loaded = data.state === "ready" ? data.data : null, closures = useMemo(() => (loaded ? mergeLive(loaded, live, Date.parse(`${today}T00:00:00+08:00`)) : null), [loaded, live, today]), dataKey = `${key}|best|${live.map((i) => i.id + i.updatedAt).join()}`, [tries, setTries] = useState(0);
  const starts = useMemo(() => list.flatMap((d) => times.map((t) => atMinutes(d, t))), [list, times]), want = `${dataKey}|${starts.join()}|${speedKmh}|${tries}`, [done, setDone] = useState<{ key: string; table: Cell[]; error?: Failed } | null>(null);
  useEffect(() => {
    if (!closures || !starts.length) return; let live = true;
    void client.ask({ type: "compare", key: dataKey, closures, starts, speedKmh }).then((r) => { if (live && r !== "stale") setDone("table" in r ? { key: want, table: r.table } : { key: want, table: [], error: r }); });
    return () => { live = false; };
  }, [client, closures, dataKey, starts, speedKmh, want]);
  const result = done?.key === want ? done : null, by = new Map(result?.table.map((c) => [c.start, c])), pick = (s: number) => { const i = toIso(s); onPick(i.slice(0, 10), i.slice(11, 16)); };
  const name = (s: number) => { const i = toIso(s), d = i.slice(0, 10); return `${weekdayName(d)} ${shortDate(d)} ${i.slice(11, 16)}`; };
  return (
    <div className="best">
      <div className="opts">
        <label>從哪天<input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>比較幾天<select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} 天</option>)}</select></label>
        <label>最早出發<input type="time" step={1800} value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label>最晚出發<input type="time" step={1800} value={b} onChange={(e) => setB(e.target.value)} /></label>
      </div>
      {bad ? <p className="warn" role="alert">{bad}</p> : data.state === "error" ? <div className="warn" role="alert"><p>封路資料載入失敗，無法比較。</p><button type="button" className="chip" onClick={data.retry}>重新載入</button></div>
        : result?.error ? <div className="warn" role="alert"><p>{result.error.error}</p>{result.error.retry && <button type="button" className="chip" onClick={() => setTries(tries + 1)}>再試一次</button>}</div>
        : !result ? <p role="status">比較中</p> : <>
          <p role="status"><b>影響最少的出發時間</b></p>
          <ol className="top3">{rankCells(result.table).slice(0, 3).map((c) => <li key={c.start}><button type="button" onClick={() => pick(c.start)}>{name(c.start)} 出發</button>：{what(c)}</li>)}</ol>
          <p className="muted">沒有查到不代表沒有封路。{incomplete}</p>
          <div className="table-wrap" role="region" aria-label="各出發時間的比較" tabIndex={0}><table className="cells"><thead><tr><th scope="col">出發</th>{list.map((d) => <th key={d} scope="col">{weekdayName(d)}<small>{shortDate(d)}</small></th>)}</tr></thead>
            <tbody>{times.map((t) => <tr key={t}><th scope="row">{clock(t)}</th>{list.map((d) => { const c = by.get(atMinutes(d, t))!; return <td key={d}><button type="button" className={c.hit ? "hit" : c.confirm ? "confirm" : "none"} aria-pressed={picked === c.start} aria-label={`${name(c.start)} 出發：${what(c)}`} onClick={() => pick(c.start)}>{c.hit > 0 && <b>{c.hit} 處會遇到</b>}{c.confirm > 0 && <span>{c.confirm} 處請確認</span>}{!c.hit && !c.confirm && <span>沒有查到</span>}</button></td>; })}</tr>)}</tbody></table></div>
          <p className="muted">點一格就會套用那個時間，看完整結果。</p>
        </>}
    </div>
  );
}
