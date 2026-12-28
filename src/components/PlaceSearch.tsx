"use client";
import { useId, useRef, useState } from "react";
import { loadPlaces } from "../lib/client.ts";
import { PLACE_KIND, searchPlaces, type Place, type PlaceIndex } from "../lib/places.ts";

/** 地圖右上角的地名搜尋。輸入的文字只在瀏覽器內比對，不會送出 */
export function PlaceSearch({ near, onPick, onClear }: { near: () => [number, number] | undefined; onPick: (p: Place) => void; onClear: () => void }) {
  const [text, setText] = useState(""), [index, setIndex] = useState<PlaceIndex | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState(false), [at, setAt] = useState(0), [hits, setHits] = useState<Place[]>([]);
  const id = useId(), input = useRef<HTMLInputElement>(null), typed = useRef("");
  const find = (ix: PlaceIndex | null, q: string) => { setHits(ix ? searchPlaces(ix, q, near()) : []); setAt(0); };
  const load = () => { if (index) return; setFailed(false); loadPlaces().then((ix) => { setIndex(ix); find(ix, typed.current); }, () => setFailed(true)); };
  const change = (q: string) => { typed.current = q; setText(q); setOpen(true); find(index, q); if (failed) load(); };
  const pick = (p: Place) => { typed.current = p.name; setText(p.name); setOpen(false); input.current?.blur(); onPick(p); };
  const clear = () => { typed.current = ""; setText(""); setHits([]); setOpen(false); onClear(); input.current?.focus(); };
  const show = open && !!text.trim(), list = show && hits.length > 0;
  return (
    <div className="place-search" role="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <input ref={input} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} placeholder="搜尋地名、道路、車站" aria-label="搜尋地名" value={text} role="combobox" aria-expanded={list} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={list ? `${id}-${at}` : undefined}
        onFocus={() => { load(); setOpen(true); }} onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; // 注音、拼音選字時的 Enter 和上下鍵不算
          if (e.key === "Escape") { if (show) setOpen(false); else if (text) clear(); }
          else if (e.key === "Enter") { const p = hits[at]; if (p) { e.preventDefault(); pick(p); } }
          else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) { e.preventDefault(); setOpen(true); setAt((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length); }
        }} />
      {text && <button type="button" className="search-clear" aria-label="清除搜尋" onClick={clear}>✕</button>}
      <ul id={`${id}-list`} role="listbox" aria-label="搜尋結果" hidden={!list}>{hits.map((p, i) => (
        <li key={`${p.name}${p.at.join()}${p.kind}`} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(p)}><b>{p.name}</b><span>{p.kind === "district" ? PLACE_KIND.district : `${p.district}・${PLACE_KIND[p.kind]}`}</span></li>
      ))}</ul>
      {show && !hits.length && <p className="search-note" role="status">{failed ? "地名資料載入失敗，請再試一次。" : index ? "找不到這個地名，請改用附近的道路、車站或行政區。只能搜尋臺北、新北、桃園。" : "載入地名"}</p>}
    </div>
  );
}
