"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ReviewAction } from "../../app/api/review/route.dev.ts";
import { useUrl } from "../../lib/client.ts";
import { confidence, dueSoon, firstDate } from "../../lib/draft.ts";
import { allTimes } from "../../lib/closures.ts";
import { localReminder } from "../../lib/closure-status.ts";
import { pbsReminder } from "../../lib/pbs-status.ts";
import type { ReviewList } from "../../lib/review-store.ts";
import { isoDate, shortDate, toIso, ms } from "../../lib/time.ts";
import { Editor } from "./Editor.tsx";
import { EventsReview } from "./EventsReview.tsx";

const LEVEL = { high: "可直接看", medium: "請留意", low: "缺資料" };
type Item = ReviewList["drafts"][number];
const lastDate = ({ file: { closure: c } }: Item) => { const t = allTimes(c); return [...t.windows.filter((w) => w.end).map((w) => isoDate(toIso(ms(w.end) - 1))), ...t.rules.map((r) => r.until ?? "9999")].sort().at(-1) ?? "9999"; };

export function ReviewPage() {
  const { params, set } = useUrl(), id = params.get("id"), tab = params.get("tab") === "events" ? "events" : "closures";
  const [list, setList] = useState<ReviewList | null>(null), [message, setMessage] = useState<{ text: string; bad?: boolean; link?: string } | null>(null), [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const load = useCallback(async () => { const r = await fetch("/api/review", { cache: "no-store" }), j = (await r.json()) as ReviewList & { error?: string }; if (!r.ok) throw new Error(j.error); setList(j); return j; }, []);
  useEffect(() => { let live = true; fetch("/api/review", { cache: "no-store" }).then((r) => r.json()).then((j: ReviewList) => { if (live) setList(j); }, () => { if (live) setMessage({ text: "讀不到審核資料，請確認 npm run dev 還在執行。", bad: true }); }); return () => { live = false; }; }, []);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  const open = (next: string | null) => { if (next === id) return; if (dirty && !window.confirm("有還沒儲存的修改，要放棄嗎？")) return; setDirty(false); setMessage(null); set({ id: next }); };
  const act = async (a: ReviewAction, done: string): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await fetch("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) }), j = (await r.json()) as { error?: string; id?: string };
      if (!r.ok) { setMessage({ text: j.error ?? "沒有成功", bad: true }); return false; }
      setDirty(false); await load();
      const day = a.action === "approve" ? firstDate(a.draft) : null;
      setMessage({ text: done, link: a.action === "approve" && day ? `/?date=${day}&id=${a.draft.closure.id}` : undefined });
      if (a.action.startsWith("event-")) return true; if (a.action === "approve" || a.action === "reject") set({ id: null }); else if (a.action === "reopen" || a.action === "restore") set({ id: a.id }); else if (j.id) set({ id: j.id });
      return true;
    } catch { setMessage({ text: "無法連到本機伺服器，剛才的動作沒有完成。", bad: true }); return false; } finally { setBusy(false); }
  };
  if (!list) return <div className="page"><h1>審核</h1><p role="status">{message?.text ?? "載入中"}</p></div>;

  const sorted = [...list.drafts].sort((a, b) => (firstDate(a.file) ?? "0000").localeCompare(firstDate(b.file) ?? "0000")), due = sorted.filter((x) => dueSoon(x.file, list.today));
  const current = sorted.filter((x) => lastDate(x) >= list.today), past = sorted.filter((x) => lastDate(x) < list.today).reverse(), picked = list.drafts.find((x) => x.file.closure.id === id);
  const rows = (items: Item[]) => <ul className="rows">{items.map((x) => { const c = x.file.closure, k = confidence(x.file, list.today), day = firstDate(x.file); return <li key={c.id}><button type="button" aria-current={c.id === id || undefined} onClick={() => open(c.id)}><span className="day">{day ? shortDate(day) : "沒日期"}</span><span className="name">{c.title || "（沒有名稱）"}{list.unverified.includes(c.id) && <small>已自動公開，標示未確認</small>}</span><b className={`level ${k}`}>{LEVEL[k]}</b></button></li>; })}</ul>;
  const tabs = <nav className="tabs" aria-label="審核項目">{([["closures", "封路", list.drafts.length], ["events", "活動", list.eventDrafts.length]] as const).map(([k, label, n]) => <button key={k} type="button" className="chip" aria-pressed={tab === k} onClick={() => { if (k === tab || (dirty && !window.confirm("有還沒儲存的修改，要放棄嗎？"))) return; setDirty(false); setMessage(null); set({ tab: k === "events" ? k : null, id: null }); }}>{label} {n}</button>)}</nav>;
  if (tab === "events") return <div className="ev-page">{tabs}{message && <p className={message.bad ? "warn" : "okay"} role={message.bad ? "alert" : "status"}>{message.text}</p>}<EventsReview list={list} act={act} busy={busy} onDirty={setDirty} dirty={dirty} /></div>;
  const gone = list.links?.links.filter((l) => l.state === "gone") ?? [], leads = list.closureStatus?.leads ?? [], changedAt = [...(list.closureStatus?.updates ?? []), ...(list.pbs?.updates ?? [])], late = list.practice ? [] : [pbsReminder(list.pbs, list.now), localReminder(list.local, list.now)].filter((x) => x !== null);
  return (
    <div className="review">
      <aside aria-label="草稿清單">
        {tabs}
        {due.length > 0 && <div className="warn due" role="alert"><b>今天或明天有 {due.length} 筆封路還沒審核</b></div>}
        {list.broken.map((b) => <p key={b} className="warn">檔案格式有問題，無法打開：{b}</p>)}
        <h2>待審核 {current.length} 筆</h2>{current.length ? rows(current) : <p className="muted">目前沒有待審核的草稿。</p>}
        {past.length > 0 && <><h2>已過期 {past.length} 筆</h2>{rows(past)}</>}
        {late.length > 0 && <div className="warn">{late.map((x) => <b key={x}>{x}<br /></b>)}<p>在專案資料夾執行 <code>npm run update</code>，再重新整理這一頁。</p></div>}
        {!late.length && list.pbs?.okAt && <p className="muted">警廣路況更新於 {shortDate(isoDate(list.pbs.okAt))} {list.pbs.okAt.slice(11, 16)}</p>}
        {(list.closureStatus?.sources ?? []).some((s) => s.enabled && !s.ok) && <div className="warn"><b>有來源這次沒有抓到</b><ul>{list.closureStatus!.sources.filter((s) => s.enabled && !s.ok).map((s) => <li key={s.id}>{s.name}：{s.error}</li>)}</ul></div>}
        {changedAt.length > 0 && <div className="warn"><b>來源內容有變動</b><ul>{changedAt.map((u) => <li key={u.id}>{u.title}</li>)}</ul></div>}
        {!!list.closureStatus?.official?.checks.length && <details open><summary>賽前比對：找到 {list.closureStatus.official.checks.length} 則官方公告</summary><ul className="done">{list.closureStatus.official.checks.map((k) => <li key={k.url}><a href={k.url} target="_blank" rel="noopener noreferrer">{k.event}（{shortDate(k.date)}）<small>{k.from}：{k.title}</small><small>{k.diffs.length ? k.diffs.join("；") : "和已核准的資料一致"}</small></a></li>)}</ul></details>}
        {!!list.closureStatus?.official?.waiting.length && <details><summary>兩週內比賽、還沒看到官方公告 {list.closureStatus.official.waiting.length} 場</summary><ul className="done">{list.closureStatus.official.waiting.map((e) => <li key={e.id}><span>{e.name}<small>{shortDate(e.date)}</small></span></li>)}</ul></details>}
        {list.stale.length > 0 && <div className="warn twins"><b>超過 90 天沒有重新確認 {list.stale.length} 筆</b><p>沒有公布結束日，請對照公告後重新核准。</p><ul>{list.stale.map((x) => <li key={x.id}>{x.title}<small>最後確認：{x.verifiedAt.slice(0, 10)}</small></li>)}</ul></div>}
        {gone.length > 0 && <div className="warn twins"><b>失效的連結 {gone.length} 個</b><p>請打開確認，再更新資料。這裡不會自動修改。</p><ul>{gone.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.url}</a><small>{l.items.map((i) => i.title).join("、")}</small><small>{l.reason}，{l.since.slice(0, 10)} 起</small></li>)}</ul></div>}
        {list.duplicates.length > 0 && <div className="warn twins"><b>可能重複的封路 {list.duplicates.length} 組</b><ul>{list.duplicates.map((x) => <li key={x.a.id + x.b.id}>{x.a.title}<small>{x.a.id}</small>{x.b.title}<small>{x.b.id}</small><small>{x.reason}</small><button type="button" className="chip" disabled={busy} onClick={() => void act({ action: "not-duplicate", id: x.a.id, other: x.b.id }, "已標成不是重複")}>已確認不是重複</button></li>)}</ul></div>}
        {leads.length > 0 && <details><summary>可能漏掉的封路線索 {leads.length} 則</summary><ul className="done">{leads.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}<small>{l.date}　{l.from ?? "臺北市交通局"}</small></a></li>)}</ul></details>}
        <button type="button" className="chip" disabled={busy} onClick={() => { if (!dirty || window.confirm("有還沒儲存的修改，要放棄嗎？")) void act({ action: "create" }, "已建立空白草稿"); }}>從零新增</button>
        <details><summary>已核准 {list.approved.length} 筆</summary><ul className="done">{[...list.approved].sort((a, b) => b.id.localeCompare(a.id)).map((c) => <li key={c.id}><span>{c.title}<small>{c.id.slice(0, 10)}</small></span><button type="button" className="chip" disabled={busy} onClick={() => { if (window.confirm(`要把「${c.title}」移回草稿修改嗎？重新核准前，它不會出現在正式網站。`)) void act({ action: "reopen", id: c.id }, "已移回草稿"); }}>修改</button></li>)}</ul></details>
        <details><summary>已退回 {list.rejected.length} 筆</summary><ul className="done">{list.rejected.map((r) => <li key={r.closure.id}><span>{r.closure.title}<small>{r.rejected.duplicateOf ? `和 ${r.rejected.duplicateOf} 重複` : r.rejected.reason || "沒有寫原因"}</small></span><button type="button" className="chip" disabled={busy} onClick={() => void act({ action: "restore", id: r.closure.id }, "已復原成草稿")}>復原</button></li>)}</ul></details>
      </aside>
      <div className="stage">
        {message && <p className={message.bad ? "warn" : "okay"} role={message.bad ? "alert" : "status"}>{message.text}{message.link && <>　<Link href={message.link} prefetch={false} target="_blank">在地圖上看</Link></>}</p>}
        {picked ? <Editor key={picked.file.closure.id + picked.rev} list={list} file={picked.file} rev={picked.rev} act={act} busy={busy} onDirty={setDirty} /> : <div className="empty"><h1>審核封路草稿</h1><p>從左邊選一筆草稿。對照來源片段和地圖，沒問題就按「核准」。</p></div>}
      </div>
    </div>
  );
}
