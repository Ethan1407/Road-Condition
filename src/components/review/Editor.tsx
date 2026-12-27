"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { ReviewAction } from "../../app/api/review/route.dev.ts";
import { CATEGORY } from "../../lib/closures.ts";
import { CLOSURE_CITIES } from "../../lib/config.ts";
import { inspect, similarTo, type DraftFile, type DraftSegment } from "../../lib/draft.ts";
import type { LngLat } from "../../lib/gpx.ts";
import type { ReviewList } from "../../lib/review-store.ts";
import type { Snap, SnapMode } from "../../lib/roads.ts";
import { toIso } from "../../lib/time.ts";
import type { Drawing } from "./ReviewMap.tsx";

const ReviewMap = dynamic(() => import("./ReviewMap.tsx").then((m) => m.ReviewMap), { ssr: false, loading: () => <div className="map" /> });
const STATUS = { confirmed: "已公告", estimated: "推測，尚未公告", cancelled: "已取消" }, BASIS = { government: "政府公告", organizer: "主辦單位", route: "依路線推測" };
const SEVERITY = { full: "全線封閉", partial: "部分管制", unknown: "沒有說明" }, ACCESS = { closed: "不能通行", open: "可以通行", unknown: "沒有說明" };
const LEVEL = { ground: "平面道路", bridge: "橋上", elevated: "高架", riverside: "河濱", tunnel: "隧道", unknown: "不確定" }, DIRECTION = { both: "雙向", forward: "只有起到終", backward: "只有終到起", unknown: "沒有說明" };
const EXTENT = { exact: "起訖點明確", approximate: "概略，實際可能較短" };
type C = DraftFile["closure"];
type Win = { start: string; end: string };

function Pick<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: Record<K, string>; onChange: (v: K) => void }) {
  return <label>{label}<select value={value} onChange={(e) => onChange(e.target.value as K)}>{(Object.keys(options) as K[]).map((k) => <option key={k} value={k}>{options[k]}</option>)}</select></label>;
}
/** 選填：沒有設定時沿用整筆封路的值 */
function Override<K extends string>({ label, value, options, onChange }: { label: string; value: K | undefined; options: Record<K, string>; onChange: (v: K | undefined) => void }) {
  return <label>{label}<select value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as K | undefined)}><option value="">和整筆相同</option>{(Object.keys(options) as K[]).map((k) => <option key={k} value={k}>{options[k]}</option>)}</select></label>;
}
function Windows({ value, onChange, label }: { value: Win[]; onChange: (w: Win[]) => void; label: string }) {
  const edit = (i: number, k: keyof Win, v: string) => onChange(value.map((w, j) => (j === i ? { ...w, [k]: v ? `${v}:00+08:00` : "" } : w)));
  return <fieldset><legend>{label}</legend>{value.map((w, i) => <div key={i} className="win">
    <input type="datetime-local" aria-label={`${label} ${i + 1} 開始`} value={w.start.slice(0, 16)} onChange={(e) => edit(i, "start", e.target.value)} /><span>到</span>
    <input type="datetime-local" aria-label={`${label} ${i + 1} 結束`} value={w.end.slice(0, 16)} onChange={(e) => edit(i, "end", e.target.value)} />
    <button type="button" className="chip" aria-label={`刪除${label} ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>刪除</button></div>)}
    <button type="button" className="chip" onClick={() => onChange([...value, value.at(-1) ?? { start: "", end: "" }])}>加一個時段</button></fieldset>;
}

type Mode = SnapMode | "line" | "area";
const MODE: Record<Mode, string> = { road: "沿道路", cycle: "沿自行車道", line: "手動描線", area: "畫範圍" };
/** legs 是目前這一段由點連成的線；done 是已經畫完的段 */
type Draw = { mode: Mode; points: LngLat[]; legs: LngLat[][]; done: LngLat[][]; busy: boolean };
const join = (legs: LngLat[][]) => legs.flat().filter((p, i, a) => !i || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);

type Props = { list: ReviewList; file: DraftFile; rev: string; act: (a: ReviewAction, done: string) => Promise<boolean>; busy: boolean; onDirty: (d: boolean) => void };
export function Editor({ list, file, rev, act, busy, onDirty }: Props) {
  const [d, setD] = useState(file), [active, setActive] = useState<number | null>(() => { const i = file.closure.segments.findIndex((s) => !s.geometry); return i >= 0 ? i : file.closure.segments.length ? 0 : null; });
  const [draw, setDraw] = useState<Draw | null>(null), [note, setNote] = useState<string | null>(null), [panel, setPanel] = useState<"reject" | "duplicate" | "replace" | null>(null), [reason, setReason] = useState(""), [other, setOther] = useState("");
  const c = d.closure, { blocking, warnings } = useMemo(() => inspect(d, { today: list.today }), [d, list.today]), alike = useMemo(() => similarTo(d, list.approved), [d, list.approved]);
  const dirty = d !== file;
  useEffect(() => { onDirty(dirty || !!draw); }, [dirty, draw, onDirty]);

  const set = (p: Partial<C>) => setD({ ...d, closure: { ...c, ...p } });
  const setSeg = (i: number, p: Partial<DraftSegment>) => set({ segments: c.segments.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const seg = active === null ? undefined : c.segments[active];

  const start = (mode: Mode) => { setNote(null); setDraw({ mode, points: [], legs: [], done: [], busy: false }); };
  const point = async (p: LngLat) => {
    if (!draw || draw.busy) return;
    const last = draw.points.at(-1); setNote(null);
    if (!last) { setDraw({ ...draw, points: [p] }); return; }
    if (draw.mode === "line" || draw.mode === "area") { setDraw({ ...draw, points: [...draw.points, p], legs: [...draw.legs, [last, p]] }); return; }
    setDraw({ ...draw, busy: true });
    const r = await fetch("/api/review/path", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: last, to: p, mode: draw.mode }) }).then((x) => x.json() as Promise<Snap & { error?: string }>).catch(() => null);
    if (r?.ok) { setDraw({ ...draw, points: [...draw.points, p], legs: [...draw.legs, r.line] }); if (r.names.length) setNote(`經過：${r.names.join(" → ")}`); }
    else { setDraw(draw); setNote(r?.error ?? (r && !r.ok ? r.reason : "無法連到本機伺服器")); }
  };
  const undo = () => draw && setDraw({ ...draw, points: draw.points.slice(0, -1), legs: draw.legs.slice(0, -1) });
  const another = () => draw?.legs.length && setDraw({ ...draw, points: [], legs: [], done: [...draw.done, join(draw.legs)] });
  const finish = () => {
    if (!draw || active === null) return;
    const five = (p: LngLat): LngLat => [+p[0].toFixed(5), +p[1].toFixed(5)];
    if (draw.mode === "area") { if (draw.points.length < 3) { setNote("範圍至少要 3 個點"); return; } const r = draw.points.map(five); setSeg(active, { geometry: { type: "Polygon", coordinates: [[...r, r[0]!]] }, problem: undefined }); }
    else {
      const lines = [...draw.done, ...(draw.legs.length ? [join(draw.legs)] : [])].map((l) => join([l.map(five)])).filter((l) => l.length > 1);
      if (!lines.length) { setNote("至少要點兩個點"); return; }
      setSeg(active, { geometry: lines.length === 1 ? { type: "LineString", coordinates: lines[0]! } : { type: "MultiLineString", coordinates: lines }, problem: undefined, extent: "exact" });
    }
    setDraw(null); setNote(null);
  };
  const drawing: Drawing = useMemo(() => (draw ? { parts: [...draw.done, join(draw.legs), ...(draw.mode === "area" && draw.points.length > 2 ? [[draw.points.at(-1)!, draw.points[0]!]] : [])], points: draw.points } : null), [draw]);
  const choose = (k: number) => { const x = seg?.candidates?.[k]; if (x && active !== null) setSeg(active, { geometry: x.geometry, problem: undefined, extent: x.extent ?? "exact" }); };
  useEffect(() => { if (!draw) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setDraw(null); setNote(null); } }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [draw]);

  const approved = [...alike, ...list.approved.filter((x) => !alike.includes(x)).sort((a, b) => b.id.localeCompare(a.id))];
  const target = <label>已核准的封路<select value={other} onChange={(e) => setOther(e.target.value)}><option value="">請選擇</option>{approved.map((x) => <option key={x.id} value={x.id}>{x.id.slice(0, 10)}　{x.title}{alike.includes(x) ? "（可能相同）" : ""}</option>)}</select></label>;

  return (
    <div className="editor">
      <header className="ed-head">
        <div><h1>{c.title || "（沒有名稱）"}</h1><p className="muted">{c.id}{dirty && "　有未儲存的修改"}</p></div>
        <div className="chips">
          <button type="button" className="button" disabled={busy || !!draw || blocking.length > 0} onClick={() => void act({ action: "approve", draft: d, rev }, `已核准「${c.title}」`)}>核准</button>
          <button type="button" className="chip" disabled={busy || !!draw || !dirty} onClick={() => void act({ action: "save", draft: d, rev }, "已儲存草稿")}>儲存草稿</button>
          {(["reject", "duplicate", "replace"] as const).map((k) => <button key={k} type="button" className="chip" aria-expanded={panel === k} disabled={busy || !!draw} onClick={() => { setPanel(panel === k ? null : k); setOther(alike[0]?.id ?? ""); }}>{{ reject: "退回", duplicate: "標為重複", replace: "取代舊資料" }[k]}</button>)}
        </div>
      </header>
      {panel === "reject" && <form className="act" onSubmit={(e) => { e.preventDefault(); void act({ action: "reject", id: c.id, rev, reason }, `已退回「${c.title}」`); }}><label>退回原因（會公開在 GitHub，選填）<input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></label><button className="button" disabled={busy}>確定退回</button></form>}
      {panel === "duplicate" && <form className="act" onSubmit={(e) => { e.preventDefault(); if (other) void act({ action: "reject", id: c.id, rev, reason: "重複", duplicateOf: other }, "已標為重複"); }}>{target}<button className="button" disabled={busy || !other}>確定是重複</button></form>}
      {panel === "replace" && <form className="act" onSubmit={(e) => { e.preventDefault(); if (other) { set({ supersedes: [...new Set([...(c.supersedes ?? []), other])] }); setPanel(null); } }}>{target}<button className="button" disabled={!other}>核准後取代這筆</button></form>}
      {blocking.length > 0 ? <div className="warn" role="status"><b>還不能核准</b><ul>{blocking.map((b) => <li key={b}>{b}</li>)}</ul></div> : <p className="okay" role="status">必填資料都齊了，對照公告沒問題就可以核准。</p>}

      <div className="ed-body">
        <section className="origin" aria-label="來源">
          <h2>來源</h2>
          <ul className="plain">{c.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></li>)}</ul>
          {d.excerpt ? <blockquote>{d.excerpt}</blockquote> : <p className="muted">沒有片段，請打開原始連結對照。</p>}
          {(d.issues.length > 0 || warnings.length > 0) && <><h2>請留意</h2><ul className="notes">{[...d.issues, ...warnings].map((w) => <li key={w}>{w}</li>)}</ul></>}
          {alike.length > 0 && <><h2>可能是同一件事</h2><ul className="notes">{alike.map((x) => <li key={x.id}>{x.title}（{x.id.slice(0, 10)}，已核准）</li>)}</ul></>}
          <details open={!file.closure.sources.length}><summary>修改來源</summary>{c.sources.map((s, i) => <div key={i} className="source"><label>名稱<input value={s.name} onChange={(e) => set({ sources: c.sources.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></label><label>網址<input type="url" value={s.url} onChange={(e) => set({ sources: c.sources.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} /></label><button type="button" className="chip" onClick={() => set({ sources: c.sources.filter((_, j) => j !== i) })}>刪除來源</button></div>)}
            <button type="button" className="chip" onClick={() => set({ sources: [...c.sources, { name: "", url: "", fetchedAt: toIso(Date.now()) }] })}>加一個來源</button></details>
        </section>

        <section className="work" aria-label="地圖與欄位">
          <div className="ed-map"><ReviewMap segments={c.segments} active={active} drawing={drawing} onPoint={(p) => void point(p)} onSegment={setActive} onCandidate={choose} />
            {draw && <div className="drawbar"><p>{draw.busy ? "計算中" : draw.mode === "area" ? "依序點出範圍的角" : draw.points.length ? "繼續點下一個點" : `${MODE[draw.mode]}：先點起點`}{note && <span role="status">{note}</span>}</p><div className="chips"><button type="button" className="button" onClick={finish} disabled={draw.busy}>完成</button><button type="button" className="chip" onClick={undo} disabled={draw.busy || !draw.points.length}>退一步</button>{draw.mode !== "area" && <button type="button" className="chip" onClick={another} disabled={draw.busy || !draw.legs.length}>再畫不相連的一段</button>}<button type="button" className="chip" onClick={() => { setDraw(null); setNote(null); }}>取消</button></div></div>}
          </div>
          <h2>路段</h2>
          <ol className="segs">{c.segments.map((s, i) => <li key={i} data-active={i === active || undefined}>
            <button type="button" className="seg-row" aria-expanded={i === active} disabled={!!draw} onClick={() => setActive(i === active ? null : i)}><span>{s.name || "（沒有名稱）"}</span><b className={s.geometry ? "has" : "none"}>{s.geometry ? (s.extent === "approximate" ? "概略" : "有路線") : s.candidates?.length ? `有 ${s.candidates.length} 條候選` : "沒有路線"}</b></button>
            {i === active && <div className="seg">
              {s.problem && <p className="muted">{s.problem}</p>}
              {!s.geometry && !!s.candidates?.length && <div className="chips">{s.candidates.map((x, k) => <button key={k} type="button" className="chip" disabled={!!draw} onClick={() => choose(k)}>用{x.label}</button>)}</div>}
              <div className="chips" role="group" aria-label="畫線">{(Object.keys(MODE) as Mode[]).map((m) => <button key={m} type="button" className="chip" disabled={!!draw} onClick={() => start(m)}>{MODE[m]}</button>)}{s.geometry && <button type="button" className="chip" disabled={!!draw} onClick={() => setSeg(i, { geometry: null })}>清除路線</button>}</div>
              <div className="fields">
                <label className="wide">路段名稱<input value={s.name} onChange={(e) => setSeg(i, { name: e.target.value })} /></label>
                <Pick label="範圍" value={s.extent} options={EXTENT} onChange={(v) => setSeg(i, { extent: v })} /><Pick label="位置" value={s.level} options={LEVEL} onChange={(v) => setSeg(i, { level: v })} /><Pick label="封閉方向" value={s.direction} options={DIRECTION} onChange={(v) => setSeg(i, { direction: v })} />
                <Override label="影響程度" value={s.severity} options={SEVERITY} onChange={(v) => setSeg(i, { severity: v })} /><Override label="自行車" value={s.bicycleAccess} options={ACCESS} onChange={(v) => setSeg(i, { bicycleAccess: v })} />
              </div>
              {s.windows ? <><Windows label="路段時段" value={s.windows} onChange={(w) => setSeg(i, { windows: w.length ? w : undefined })} /></> : <button type="button" className="chip" onClick={() => setSeg(i, { windows: c.windows.length ? c.windows : [{ start: "", end: "" }] })}>這段的時間不一樣</button>}
              <button type="button" className="chip" disabled={!!draw} onClick={() => { set({ segments: c.segments.filter((_, j) => j !== i) }); setActive(null); }}>刪除這個路段</button>
            </div>}
          </li>)}</ol>
          <button type="button" className="chip" disabled={!!draw} onClick={() => { set({ segments: [...c.segments, { name: "", geometry: null, extent: "exact", level: "ground", direction: "unknown" }] }); setActive(c.segments.length); }}>加一個路段</button>

          <h2>封路資料</h2>
          <div className="fields">
            <label className="wide">名稱<input value={c.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} /></label>
            <Pick label="種類" value={c.category} options={CATEGORY} onChange={(v) => set({ category: v })} /><Pick label="狀態" value={c.status} options={STATUS} onChange={(v) => set({ status: v })} /><Pick label="依據" value={c.basis} options={BASIS} onChange={(v) => set({ basis: v })} />
            <Pick label="整筆影響程度" value={c.severity} options={SEVERITY} onChange={(v) => set({ severity: v })} /><Pick label="整筆自行車" value={c.bicycleAccess} options={ACCESS} onChange={(v) => set({ bicycleAccess: v })} />
            <label>對應活動<select value={c.eventId ?? ""} onChange={(e) => set({ eventId: e.target.value || undefined })}><option value="">沒有</option>{list.events.map((e) => <option key={e.id} value={e.id}>{e.startDate}　{e.name}</option>)}</select></label>
          </div>
          <fieldset><legend>縣市</legend><div className="chips">{(Object.keys(CLOSURE_CITIES) as (keyof typeof CLOSURE_CITIES)[]).map((k) => <label key={k} className="check"><input type="checkbox" checked={c.city.includes(k)} onChange={(e) => set({ city: e.target.checked ? [...c.city, k] : c.city.filter((x) => x !== k) })} />{CLOSURE_CITIES[k]}</label>)}</div></fieldset>
          <Windows label="封閉時段" value={c.windows} onChange={(w) => set({ windows: w })} />
          {c.daily ? <fieldset><legend>每天固定時段</legend><div className="win"><input type="date" aria-label="每日管制起始日" value={c.daily.from} onChange={(e) => e.target.value && set({ daily: { ...c.daily!, from: e.target.value } })} /><span>到</span><input type="date" aria-label="每日管制結束日，空白代表尚未公布" value={c.daily.until ?? ""} onChange={(e) => set({ daily: { ...c.daily!, until: e.target.value || null } })} /></div>
            {c.daily.closed.map((w, i) => <div key={i} className="win">{(["start", "end"] as const).map((k) => <input key={k} aria-label={`每日時段 ${i + 1} ${k === "start" ? "開始" : "結束"}`} defaultValue={w[k]} pattern="([01]\d|2[0-3]):[0-5]\d|24:00" placeholder="08:00" onBlur={(e) => { if (e.target.validity.valid && e.target.value) set({ daily: { ...c.daily!, closed: c.daily!.closed.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) } }); else e.target.value = w[k]; }} />)}{c.daily!.closed.length > 1 && <button type="button" className="chip" onClick={() => set({ daily: { ...c.daily!, closed: c.daily!.closed.filter((_, j) => j !== i) } })}>刪除</button>}</div>)}
            <div className="chips"><button type="button" className="chip" onClick={() => set({ daily: { ...c.daily!, closed: [...c.daily!.closed, { start: "00:00", end: "24:00" }] } })}>加一個每日時段</button><button type="button" className="chip" onClick={() => set({ daily: undefined })}>不是每天固定</button></div></fieldset>
            : <button type="button" className="chip" onClick={() => set({ daily: { from: list.today, until: null, closed: [{ start: "22:00", end: "24:00" }, { start: "00:00", end: "06:00" }] } })}>改用每天固定時段</button>}
          {!!c.supersedes?.length && <fieldset><legend>核准後取代</legend>{c.supersedes.map((x) => <p key={x}>{list.approved.find((a) => a.id === x)?.title ?? x} <button type="button" className="chip" onClick={() => set({ supersedes: c.supersedes!.filter((y) => y !== x) })}>取消取代</button></p>)}</fieldset>}
          <div className="fields"><label className="wide">說明（會公開顯示，不要放姓名或電話）<textarea rows={3} maxLength={500} value={c.notes ?? ""} onChange={(e) => set({ notes: e.target.value || undefined })} /></label><label className="wide">天候（例如：遇雨順延）<input maxLength={100} value={c.rainPolicy ?? ""} onChange={(e) => set({ rainPolicy: e.target.value || undefined })} /></label></div>
        </section>
      </div>
    </div>
  );
}
