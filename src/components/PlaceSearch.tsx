"use client";
import { useId, useRef, useState } from "react";
import { COUNTY_BOUNDS, COUNTY_CODES, regionOf, REGION_NAMES, type CountyCode, type Region } from "../lib/counties.ts";
import { loadPlaces } from "../lib/client.ts";
import { PLACE_KIND, searchPlaces, type Place, type PlaceIndex } from "../lib/places.ts";

/** 地圖右上角的地名搜尋。輸入的文字只在瀏覽器內比對，不會送出 */
export function PlaceSearch({ county, near, onPick, onClear }: { county: CountyCode | null; near: () => [number, number] | undefined; onPick: (p: Place) => void; onClear: () => void }) {
  const [text, setText] = useState(""), [index, setIndex] = useState<PlaceIndex | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState(false), [at, setAt] = useState(0), [shut, setShut] = useState(true), [hits, setHits] = useState<Place[]>([]);
  const id = useId(), input = useRef<HTMLInputElement>(null), typed = useRef("");
  const parts = useRef(new Map<Region | "top", PlaceIndex>()), [all, setAll] = useState(false);
  /** 先載入全台常用地名和眼前這一區；找到的太少才載入其他區 */
  const load = (want: (Region | "top")[]) => {
    const need = want.filter((k) => !parts.current.has(k)); if (!need.length) return; setFailed(false);
    void Promise.allSettled(need.map(async (k) => { parts.current.set(k, await loadPlaces(k)); })).then((r) => {
      const ix = [...parts.current.values()].flat(); if (r.some((x) => x.status === "rejected")) setFailed(true); if (!ix.length) return;
      setIndex(ix); setAll(REGION_NAMES.every((k) => parts.current.has(k))); find(ix, typed.current);
    });
  };
  const here = (): Region[] => { const c = near(); if (county) return [regionOf(county)]; return c ? [...new Set(COUNTY_CODES.filter((k) => { const b = COUNTY_BOUNDS[k]; return c[0] >= b[0] && c[0] <= b[2] && c[1] >= b[1] && c[1] <= b[3]; }).map(regionOf))] : []; };
  const find = (ix: PlaceIndex | null, q: string) => { const found = ix ? searchPlaces(ix, q, near()) : []; setHits(found); setAt(0); if (ix && q.trim().length > 1 && found.length < 4) load([...REGION_NAMES]); };
  const change = (q: string) => { typed.current = q; setText(q); setOpen(true); if (failed || !index) load(["top", ...here()]); find(index, q); };
  const pick = (p: Place) => { typed.current = p.name; setText(p.name); setOpen(false); input.current?.blur(); onPick(p); };
  const clear = () => { typed.current = ""; setText(""); setHits([]); setOpen(false); onClear(); input.current?.focus(); };
  // 手機上先收成一個圖示，不擋住地圖
  const reveal = () => { setShut(false); requestAnimationFrame(() => input.current?.focus()); };
  const show = open && !!text.trim(), list = show && hits.length > 0;
  return (
    <div className="place-search" role="search" data-shut={(shut && !text) || undefined} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); if (!text) setShut(true); } }}>
      <button type="button" className="search-open" aria-label="搜尋地名" onClick={reveal}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="m15.5 15.5 5.5 5.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
      <input ref={input} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} placeholder="搜尋地名、道路、車站" aria-label="輸入地名" value={text} role="combobox" aria-expanded={list} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={list ? `${id}-${at}` : undefined}
        onFocus={() => { load(["top", ...here()]); setOpen(true); }} onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; // 注音、拼音選字時的 Enter 和上下鍵不算
          if (e.key === "Escape") { if (show) setOpen(false); else if (text) clear(); }
          else if (e.key === "Enter") { const p = hits[at]; if (p) { e.preventDefault(); pick(p); } }
          else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) { e.preventDefault(); setOpen(true); setAt((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length); }
        }} />
      {text && <button type="button" className="search-clear" aria-label="清除搜尋" onClick={clear}>✕</button>}
      <ul id={`${id}-list`} role="listbox" aria-label="搜尋結果" hidden={!list}>{hits.map((p, i) => (
        <li key={`${p.name}${p.at.join()}${p.kind}`} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(p)}><b>{p.name}</b><span>{p.kind === "district" ? p.district : `${p.district}・${PLACE_KIND[p.kind]}`}</span></li>
      ))}</ul>
      {show && !hits.length && <p className="search-note" role="status">{failed ? "地名資料載入失敗，請再試一次。" : index && (all || text.trim().length < 2) ? "找不到這個地名，請改用附近的道路、車站或行政區。" : "載入地名"}</p>}
    </div>
  );
}
