"use client";
import { useState } from "react";
import type { ReviewAction } from "../../app/api/review/route.dev.ts";
import { COUNTY_NAMES } from "../../lib/counties.ts";
import { inspectEvent, isReady, type EventDraft } from "../../lib/event-draft.ts";
import type { ReviewList } from "../../lib/review-store.ts";
import type { SportsEvent } from "../../lib/schema.ts";
import { Missing } from "./Missing.tsx";

const SPORTS = { cycling: "自行車", running: "路跑", triathlon: "鐵人", other: "其他" } as const, STATUS = { scheduled: "如期", postponed: "延期", cancelled: "取消" } as const;
type Item = ReviewList["eventDrafts"][number];
type Act = (a: ReviewAction, done: string) => Promise<boolean>;
const lastDay = (e: SportsEvent) => e.endDate ?? e.startDate, when = (e: SportsEvent) => `${e.startDate}${e.endDate ? ` 到 ${e.endDate.slice(5)}` : ""}`;

export function EventsReview({ list, act, busy, onDirty, dirty }: { list: ReviewList; act: Act; busy: boolean; onDirty: (d: boolean) => void; dirty: boolean }) {
  const [city, setCity] = useState(""), [sport, setSport] = useState(""), [time, setTime] = useState("next"), [picked, setPicked] = useState<ReadonlySet<string>>(new Set()), [editing, setEditing] = useState<string | null>(null), [reason, setReason] = useState("");
  const { today } = list, sorted = [...list.eventDrafts].sort((a, b) => a.file.event.startDate.localeCompare(b.file.event.startDate));
  const shown = sorted.filter(({ file: { event: e } }) => (!city || (city === "none" ? !e.venue.city : e.venue.city === city)) && (!sport || e.sport === sport) && (time === "all" || lastDay(e) >= today === (time === "next")));
  const ready = shown.filter((x) => isReady(x.file, today)), check = shown.filter((x) => !isReady(x.file, today)), chosen = shown.filter((x) => picked.has(x.file.event.id));
  const items = chosen.map((x) => ({ id: x.file.event.id, rev: x.rev })), stuck = chosen.filter((x) => inspectEvent(x.file, today).blocking.length);
  const pick = (id: string, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const run = async (a: ReviewAction, done: string) => { if (await act(a, done)) { setPicked(new Set()); setReason(""); } };
  const edit = (id: string | null) => { if (dirty && !window.confirm("有還沒儲存的修改，要放棄嗎？")) return; onDirty(false); setEditing(id); };
  const tracking = [...list.approvedEvents, ...list.eventDrafts.map((d) => d.file.event)].filter((e) => lastDay(e) >= today && e.venue.city && e.status !== "cancelled" && ![...list.approved, ...list.drafts.map((d) => d.file.closure)].some((c) => c.eventId === e.id)).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const failed = list.status?.sources.filter((s) => s.enabled && !s.ok) ?? [];
  const rows = (xs: Item[]) => <ul className="ev-rows">{xs.map((x) => { const e = x.file.event, r = inspectEvent(x.file, today); return (
    <li key={e.id}><div className="ev-row">
      <label><input type="checkbox" aria-label={`選取 ${e.name}`} checked={picked.has(e.id)} onChange={(v) => pick(e.id, v.target.checked)} /></label>
      <span className="when">{when(e)}</span>
      <div className="what"><b>{e.name}</b><small>{SPORTS[e.sport]}　{e.venue.city ?? "沒有縣市"}　{e.venue.name}{e.distances.length > 0 && `　${e.distances.join("、")}`}</small><small>來源：{e.sources.map((s, i) => <span key={s.name}>{i > 0 && "、"}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}{(e.registration.url ?? e.officialUrl) && <>　<a href={e.registration.url ?? e.officialUrl} target="_blank" rel="noopener noreferrer">活動網頁</a></>}</small>{[...r.blocking, ...r.warnings].map((w) => <p key={w} className="bad">{w}</p>)}</div>
      <button type="button" className="chip" aria-expanded={editing === e.id} onClick={() => edit(editing === e.id ? null : e.id)}>{editing === e.id ? "收起" : "修改"}</button>
    </div>{editing === e.id && <Form key={x.rev} item={x} busy={busy} act={async (a, m) => { const ok = await act(a, m); if (ok) setEditing(null); return ok; }} onDirty={onDirty} />}</li>); })}</ul>;
  const all = (xs: Item[]) => <button type="button" className="chip" onClick={() => { const on = xs.some((x) => !picked.has(x.file.event.id)); setPicked((s) => { const n = new Set(s); for (const x of xs) if (on) n.add(x.file.event.id); else n.delete(x.file.event.id); return n; }); }}>{xs.every((x) => picked.has(x.file.event.id)) ? "全部取消" : `全選這 ${xs.length} 場`}</button>;
  return <>
    <h1>審核活動</h1>
    {failed.length > 0 && <div className="warn" role="alert"><b>有 {failed.length} 個網站這次沒有抓到</b><ul>{failed.map((s) => <li key={s.id}>{s.name}：{s.error}</li>)}</ul></div>}
    {!!list.status?.updates.length && <div className="warn"><b>已核准的活動，來源日期不同</b><ul>{list.status.updates.map((u) => <li key={u.id}>{u.name}：{u.text}</li>)}</ul></div>}
    {!!list.status?.gone?.length && <div className="warn"><b>來源網站已經找不到的活動，可能改期或取消</b><ul>{list.status.gone.filter((g) => list.eventDrafts.some((d) => d.file.event.id === g.id)).map((g) => <li key={g.id}>{g.id.slice(0, 10)}　{g.name}</li>)}</ul></div>}
    <div className="ev-filter">
      <label>縣市<select value={city} onChange={(e) => setCity(e.target.value)}><option value="">全台</option>{COUNTY_NAMES.map((c) => <option key={c}>{c}</option>)}<option value="none">沒有縣市</option></select></label>
      <label>運動<select value={sport} onChange={(e) => setSport(e.target.value)}><option value="">全部</option>{Object.entries(SPORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>時間<select value={time} onChange={(e) => setTime(e.target.value)}><option value="next">還沒結束</option><option value="past">已經結束</option><option value="all">全部</option></select></label>
    </div>
    <div className="ev-bar" role="group" aria-label="批次處理">
      <span>已選 {chosen.length} 場{chosen.length > 0 && "，還沒存檔，請按核准或退回"}</span>
      <button type="button" className="button" disabled={busy || dirty || !chosen.length || stuck.length > 0} onClick={() => void run({ action: "event-approve", items }, `已核准 ${items.length} 場活動`)}>核准選取的活動</button>
      <input aria-label="退回原因" placeholder="退回原因（可不填）" value={reason} onChange={(e) => setReason(e.target.value)} />
      <button type="button" className="chip" disabled={busy || dirty || !chosen.length} onClick={() => { if (window.confirm(`要退回選取的 ${items.length} 場嗎？之後可以復原。`)) void run({ action: "event-reject", items, reason }, `已退回 ${items.length} 場活動`); }}>退回</button>
      {stuck.length > 0 && <span className="bad">選取的活動有 {stuck.length} 場還缺資料，請先修改或取消選取。</span>}
    </div>
    <h2>資料齊全 {ready.length} 場</h2>{ready.length > 0 && <div>{all(ready)}</div>}{rows(ready)}
    <h2>要先看過 {check.length} 場</h2>{rows(check)}
    <Missing list={list} act={act} busy={busy} />
    {!!list.status?.undated.length && <details><summary>網站還沒寫日期 {list.status.undated.length} 場</summary><ul>{list.status.undated.map((u) => <li key={u.url}><a href={u.url} target="_blank" rel="noopener noreferrer">{u.name}</a></li>)}</ul></details>}
    <details><summary>還沒有封路資料的活動 {tracking.length} 場</summary><ul>{tracking.map((e) => <li key={e.id}>{e.startDate}　{e.name}</li>)}</ul></details>
    <details><summary>已核准 {list.approvedEvents.length} 場</summary><ul className="done">{list.approvedEvents.map((e) => <li key={e.id}><span>{e.name}<small>{when(e)}</small></span><button type="button" className="chip" disabled={busy || dirty} onClick={() => { if (window.confirm(`要把「${e.name}」移回草稿修改嗎？重新核准前，它不會出現在正式網站。`)) void run({ action: "event-reopen", id: e.id }, "已移回草稿"); }}>修改</button></li>)}</ul></details>
    <details><summary>已退回 {list.rejectedEvents.length} 場</summary><ul className="done">{list.rejectedEvents.map((r) => <li key={r.event.id}><span>{r.event.name}<small>{r.rejected.reason || "沒有寫原因"}</small></span><button type="button" className="chip" disabled={busy || dirty} onClick={() => void run({ action: "event-restore", id: r.event.id }, "已復原成草稿")}>復原</button></li>)}</ul></details>
    {list.status && <details><summary>各網站抓取結果</summary><ul>{list.status.sources.map((s) => <li key={s.id}>{s.name}：{!s.enabled ? "已停用" : s.ok ? `${s.count} 筆` : `失敗，${s.error}`}</li>)}</ul></details>}
  </>;
}

function Form({ item, act, busy, onDirty }: { item: Item; act: Act; busy: boolean; onDirty: (d: boolean) => void }) {
  const [e, setE] = useState(item.file.event);
  const set = (p: Partial<SportsEvent>) => { setE((x) => ({ ...x, ...p })); onDirty(true); };
  const save = () => { const draft: EventDraft = { ...item.file, event: { ...e, name: e.name.trim(), venue: { ...e.venue, name: e.venue.name.trim() } } }; void act({ action: "event-save", draft, rev: item.rev }, "已儲存，可以核准了"); };
  return <div className="ev-form"><div className="fields">
    <label className="wide">活動名稱<input value={e.name} onChange={(v) => set({ name: v.target.value })} /></label>
    <label>開始日期<input type="date" value={e.startDate} onChange={(v) => set({ startDate: v.target.value })} /></label>
    <label>結束日期（只有一天就留白）<input type="date" value={e.endDate ?? ""} onChange={(v) => set({ endDate: v.target.value || undefined })} /></label>
    <label>開始時間<input type="time" value={e.startTime ?? ""} onChange={(v) => set({ startTime: v.target.value || undefined })} /></label>
    <label>縣市<select value={e.venue.city ?? ""} onChange={(v) => set({ venue: { ...e.venue, city: (v.target.value || undefined) as SportsEvent["venue"]["city"] } })}><option value="">請選擇</option>{COUNTY_NAMES.map((c) => <option key={c}>{c}</option>)}</select></label>
    <label>地點<input value={e.venue.name} onChange={(v) => set({ venue: { ...e.venue, name: v.target.value } })} /></label>
    <label>運動<select value={e.sport} onChange={(v) => set({ sport: v.target.value as SportsEvent["sport"] })}>{Object.entries(SPORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>狀態<select value={e.status} onChange={(v) => set({ status: v.target.value as SportsEvent["status"] })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="wide">報名網址<input type="url" value={e.registration.url ?? ""} onChange={(v) => set({ registration: { ...e.registration, url: v.target.value || undefined } })} /></label>
    <label className="wide">官方網址<input type="url" value={e.officialUrl ?? ""} onChange={(v) => set({ officialUrl: v.target.value || undefined })} /></label>
  </div><div><button type="button" className="button" disabled={busy} onClick={save}>儲存修改</button></div></div>;
}
