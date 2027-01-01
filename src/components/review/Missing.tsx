"use client";
import { useState } from "react";
import type { ReviewAction } from "../../app/api/review/route.dev.ts";
import { extract, type Found } from "../../lib/extract.ts";
import { FIELDS, missingList, type Gap } from "../../lib/missing.ts";
import type { ReviewList } from "../../lib/review-store.ts";
import type { SportsEvent } from "../../lib/schema.ts";
import { ClosureText } from "../Coverage.tsx";

type Act = (a: ReviewAction, done: string) => Promise<boolean>;
const pages = (e: SportsEvent) => [...new Map([...(e.officialUrl ? [["官方網站", e.officialUrl]] : []), ...(e.registration.url ? [["報名頁", e.registration.url]] : []), ...e.sources.map((s) => [s.name, s.url])].map(([n, u]) => [u!, n!])).entries()];

export function Missing({ list, act, busy }: { list: ReviewList; act: Act; busy: boolean }) {
  const [open, setOpen] = useState<string | null>(null), gaps = missingList(list.approvedEvents, list.today), checked = new Map(list.missing?.events.map((x) => [x.id, x]));
  return <details className="missing"><summary>缺資料的活動 {gaps.length} 場</summary>
    <p className="muted">雙北桃園和快到的排前面。賽前 60 天起每週自動重查，14 天起每天重查。</p>
    <ul className="miss-rows">{gaps.map((g) => { const e = g.event, c = checked.get(e.id); return <li key={e.id}><div className="ev-row">
      <span className="when">{e.startDate}<small>{g.days} 天後</small></span>
      <div className="what"><b>{e.name}</b><small>{e.venue.city}　封路：<ClosureText e={e} /></small><p className="bad">缺 {g.fields.map((f) => FIELDS[f]).join("、")}</p>
        <small>{pages(e).map(([u, n], i) => <span key={u}>{i > 0 && "　"}<a href={u} target="_blank" rel="noopener noreferrer">{n}</a></span>)}</small>
        {c && <small>上次重查 {c.checkedAt.slice(0, 10)}{c.error && `，有網頁讀不到（${c.error}）`}</small>}
        {c?.found?.map((x) => <small key={x.field + x.url}>可能的{FIELDS[x.field]}：{x.text}，<a href={x.url} target="_blank" rel="noopener noreferrer">請打開核對</a></small>)}</div>
      <button type="button" className="chip" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "收起" : "補資料"}</button>
    </div>{open === e.id && <Fill gap={g} busy={busy} act={async (a, m) => { const ok = await act(a, m); if (ok) setOpen(null); return ok; }} />}</li>; })}</ul>
  </details>;
}

function Fill({ gap: { event: e, fields }, act, busy }: { gap: Gap; act: Act; busy: boolean }) {
  // 貼上的原文只留在這個欄位，按下「找出資料」就清空，不會送到伺服器
  const [raw, setRaw] = useState(""), [found, setFound] = useState<Found | null>(null), [time, setTime] = useState(""), [dist, setDist] = useState(""), [org, setOrg] = useState(""), [url, setUrl] = useState(""), [source, setSource] = useState("");
  const read = () => { const x = extract(raw); setRaw(""); setFound(x); if (x.start) setTime(x.start); if (x.distances.length) setDist(x.distances.join("、")); };
  const year = Number(e.startDate.slice(0, 4)), oldYear = found && found.years.length > 0 && !found.years.includes(year), need = (f: string) => (fields as string[]).includes(f);
  const save = () => void act({ action: "event-fill", id: e.id, source, patch: { ...(need("startTime") && time ? { startTime: time } : {}), ...(need("distances") && dist.trim() ? { distances: dist.split(/[、,，\s]+/).filter(Boolean) } : {}), ...(need("organizer") && org.trim() ? { organizer: org.trim() } : {}), ...(need("registration") && url.trim() ? { registrationUrl: url.trim() } : {}) } }, "已補上資料");
  return <div className="ev-form">
    <label className="wide">貼上文字<textarea rows={4} value={raw} onChange={(v) => setRaw(v.target.value)} placeholder="打開網頁，把簡章文字貼在這裡" /></label>
    <div><button type="button" className="chip" disabled={!raw.trim()} onClick={read}>找出資料</button> <small className="muted">原文用完就清掉，不會存檔</small></div>
    {found && <div className="found" role="status">
      {oldYear && <p className="bad">文字裡的年份是 {found.years.join("、")}，這場是 {year} 年，請確認不是往年的簡章。</p>}
      {found.times.length > 0 ? <ul>{found.times.slice(0, 30).map((t) => <li key={t.label + t.time}><button type="button" className="chip" onClick={() => setTime(t.time)}>{t.time}</button> {t.label}：{t.near}</li>)}</ul> : <p>沒有找到時間</p>}
      <p>距離：{found.distances.join("、") || "沒有找到"}</p>
      <p>可能的封路路段：{found.roads.join("；") || "沒有找到"}{found.roads.length > 0 && "。要新增封路請到「封路」頁按「從零新增」"}</p>
      {found.urls.length > 0 && <p>網址：{found.urls.join("　")}</p>}
    </div>}
    <div className="fields">
      {need("startTime") && <label>起跑時間<input type="time" value={time} onChange={(v) => setTime(v.target.value)} /></label>}
      {need("distances") && <label>距離<input value={dist} onChange={(v) => setDist(v.target.value)} placeholder="42K、21K" /></label>}
      {need("organizer") && <label>主辦單位<input value={org} onChange={(v) => setOrg(v.target.value)} /></label>}
      {need("registration") && <label className="wide">報名網址<input type="url" value={url} onChange={(v) => setUrl(v.target.value)} /></label>}
      <label className="wide">資料來源網址（必填）<input type="url" value={source} onChange={(v) => setSource(v.target.value)} /></label>
    </div>
    <div><button type="button" className="button" disabled={busy || !/^https?:\/\/\S+$/.test(source) || !((need("startTime") && time) || (need("distances") && dist.trim()) || (need("organizer") && org.trim()) || (need("registration") && url.trim()))} onClick={save}>核對過了，存檔</button></div>
  </div>;
}
