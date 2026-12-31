"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MlMap, LayerSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { verdict, type ActiveClosure } from "../lib/closures.ts";
import type { LiveItem } from "../lib/live-types.ts";
import { boundsOf, MARK_PX, marks, realFrom, type Bounds } from "../lib/map-marks.ts";
import { animate, createMap, MAP_COLORS, type Created } from "../lib/map.ts";
import type { Theme } from "../lib/theme.ts";

const LABEL = { full: "全線封閉", partial: "部分管制", estimated: "推測", live: "即時" };
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

function toGeoJson(items: ActiveClosure[], selected: string | null): FeatureCollection {
  return { type: "FeatureCollection", features: [...items.flatMap((item) => { const c = item.closure, from = realFrom(item); return item.segments.map((s, k) => ({
    type: "Feature" as const, geometry: s.segment.geometry,
    properties: { ids: c.id, from: from[k], style: s.style, area: s.segment.geometry.type.endsWith("Polygon"), unverified: c.verification === "unverified", selected: c.id === selected,
      label: LABEL[s.style] + (c.verification === "unverified" ? "・未確認" : "") },
  })); }), ...marks(items, selected)] };
}
type Colors = (typeof MAP_COLORS)[Theme];
/** 未確認資料用的灰底斜紋 */
function hatch(c: Colors): ImageData { return draw(16, 16, 1, (g) => { g.fillStyle = c.hatch[1]; g.fillRect(0, 0, 16, 16); g.strokeStyle = c.hatch[0]; g.lineWidth = 3; for (let i = -16; i <= 32; i += 8) { g.beginPath(); g.moveTo(i, 16); g.lineTo(i + 16, 0); g.stroke(); } }); }
function draw(w: number, h: number, scale: number, paint: (g: CanvasRenderingContext2D) => void): ImageData {
  const el = document.createElement("canvas"); el.width = w * scale; el.height = h * scale;
  const g = el.getContext("2d")!; g.scale(scale, scale); paint(g); return g.getImageData(0, 0, el.width, el.height);
}
/** 短路段標記：樣式和正常線段一樣，只是長度固定 */
function markImage(kind: string, on: boolean, c: Colors): ImageData {
  const w = MARK_PX + 8, h = 20;
  return draw(w, h, 2, (g) => {
    const line = (color: string | CanvasPattern, width: number, cap: CanvasLineCap = "round", dash: number[] = []) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = cap; g.setLineDash(dash); const pad = 4 + (cap === "round" ? 4 : 0); g.beginPath(); g.moveTo(pad, h / 2); g.lineTo(w - pad, h / 2); g.stroke(); };
    if (on) { line(c.ink, 18); line("#fff", 14); } else line("#fff", 13);
    if (kind === "full") line(c.full, 8);
    else if (kind === "partial") { line(c.partial, 10); line("#fff", 3); }
    else if (kind === "estimated") line(MAP_COLORS.light.estimated, 7, "butt", [6, 4]);
    else { const p = document.createElement("canvas"); p.width = p.height = 16; p.getContext("2d")!.putImageData(hatch(MAP_COLORS.light), 0, 0); const fill = g.createPattern(p, "repeat")!; fill.setTransform(new DOMMatrix().scale(0.5)); line(MAP_COLORS.light.hatch[0], 11); line(fill, 9); }
  });
}
/** 即時狀況只有代表點：三角形警示，不會和封路的線混淆 */
function warnImage(on: boolean, c: Colors): ImageData {
  return draw(36, 34, 2, (g) => {
    g.beginPath(); g.moveTo(18, 4); g.lineTo(33, 30); g.lineTo(3, 30); g.closePath(); g.lineJoin = "round";
    g.strokeStyle = on ? c.ink : "#fff"; g.lineWidth = on ? 7 : 5; g.stroke(); g.fillStyle = MAP_COLORS.light.live; g.fill(); g.strokeStyle = MAP_COLORS.light.live; g.lineWidth = 2; g.stroke();
    g.fillStyle = "#fff"; g.fillRect(16.5, 13, 3, 9); g.fillRect(16.5, 24, 3, 3);
  });
}
const is = (style: string) => ["==", ["get", "style"], style] as const;
const real = [">=", ["zoom"], ["get", "from"]] as const, line = ["all", ["has", "style"], real, ["!", ["get", "area"]]] as const, area = ["all", ["has", "style"], real, ["get", "area"]] as const;
const sure = [...line.slice(1), ["!", ["get", "unverified"]]];
const round = { "line-join": "round", "line-cap": "round" } as const;
const W = (n: number, min = n * 0.8) => ["interpolate", ["linear"], ["zoom"], 9, ["case", ["get", "selected"], n * 1.2, min], 14, ["case", ["get", "selected"], n * 1.9, n * 1.3]];
const layers = (c: Colors) => [
  { id: "area", type: "fill", filter: area, paint: { "fill-color": ["match", ["get", "style"], "full", c.full, "partial", c.partial, "live", c.live, c.estimated], "fill-opacity": ["case", ["get", "selected"], 0.3, 0.17] } },
  { id: "area-hatch", type: "fill", filter: ["all", ...area.slice(1), ["get", "unverified"]], paint: { "fill-pattern": "hatch", "fill-opacity": 0.22 } },
  { id: "area-edge", type: "line", filter: area, layout: round, paint: { "line-color": ["match", ["get", "style"], "full", c.full, "partial", c.partial, "live", c.live, c.estimated], "line-width": W(4) } },
  { id: "selected", type: "line", filter: ["all", ["has", "style"], real, ["get", "selected"]], layout: round, paint: { "line-color": c.ink, "line-width": W(12) } },
  { id: "casing", type: "line", filter: line, layout: round, paint: { "line-color": "#fff", "line-width": W(8) } },
  { id: "unverified", type: "line", filter: ["all", ...line.slice(1), ["get", "unverified"]], layout: round, paint: { "line-pattern": "hatch", "line-width": W(6.5) } },
  { id: "solid", type: "line", filter: ["all", ...sure, ["!", is("estimated")]], layout: round, paint: { "line-color": ["match", ["get", "style"], "full", c.full, "live", c.live, c.partial], "line-width": W(5) } },
  // 部分管制中間多一條細線變成雙線，不靠顏色也能和全線封閉分開
  { id: "partial-core", type: "line", filter: ["all", ...sure, is("partial")], layout: round, paint: { "line-color": c.paper, "line-width": W(1.7) } },
  { id: "estimated", type: "line", filter: ["all", ...sure, is("estimated")], paint: { "line-color": MAP_COLORS.light.estimated, "line-width": W(4.5), "line-dasharray": [2, 1.1] } },
  { id: "label", type: "symbol", minzoom: 12.5, filter: line, layout: { "symbol-placement": "line", "symbol-spacing": 320, "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-offset": [0, 1.3] }, paint: { "text-color": c.ink, "text-halo-color": c.paper, "text-halo-width": 2 } },
  { id: "marks", type: "symbol", filter: ["all", ["has", "mark"], ["==", ["zoom"], ["get", "z"]]], layout: { "icon-image": ["get", "icon"], "icon-rotate": ["get", "angle"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "rank"], "text-field": ["case", [">", ["get", "n"], 1], ["concat", ["to-string", ["get", "n"]], " 筆"], ""], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.4], "text-optional": true }, paint: { "text-color": c.ink, "text-halo-color": c.paper, "text-halo-width": 2 } },
  { id: "live", type: "symbol", source: "live", layout: { "icon-image": ["case", ["get", "selected"], "warn-on", "warn"], "icon-allow-overlap": true, "icon-ignore-placement": true, "text-field": "大約位置", "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.7], "text-optional": true }, paint: { "text-color": c.live, "text-halo-color": c.paper, "text-halo-width": 2 } },
];

const NO_LIVE: LiveItem[] = [];
const toPoints = (live: LiveItem[], selected: string | null): FeatureCollection => ({ type: "FeatureCollection", features: live.flatMap((i) => (i.point ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: i.point }, properties: { ids: i.id, selected: i.id === selected } }] : [])) });
export type Pad = { top: number; right: number; bottom: number; left: number };
type Props = {
  items: ActiveClosure[]; /** 即時封閉的代表點 */ live?: LiveItem[]; selected?: string | null; onSelect?: (id: string) => void; /** 改變時把地圖移到選到的封路 */ focus?: string | null; fitAll?: boolean;
  /** 選縣市時移過去的範圍 */ area?: Bounds | null; /** 被抽屜、圖例擋住的寬度，移動地圖時避開 */ pad?: () => Pad;
  /** 搜尋到的地名：移過去並放標記 */ place?: { name: string; at: [number, number]; zoom: number } | null; /** 目前畫面中心，給搜尋排序用 */ centerRef?: RefObject<(() => [number, number] | undefined) | null>; embedded?: boolean; label: string;
};
const EVEN = (): Pad => ({ top: 36, right: 36, bottom: 36, left: 36 });

export function ClosureMap({ items, live = NO_LIVE, selected = null, onSelect, focus = null, fitAll = false, area: view = null, pad = EVEN, place = null, centerRef, embedded = false, label }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), pin = useRef<Created["marker"] | null>(null), latest = useRef({ items, live, selected, onSelect, pad });
  const [ready, setReady] = useState(0), [problem, setProblem] = useState<string | null>(null), [choices, setChoices] = useState<{ ids: string[]; x: number; y: number } | null>(null);
  useEffect(() => { latest.current = { items, live, selected, onSelect, pad }; });

  useEffect(() => {
    let dead = false, m: MlMap | undefined;
    const setup = (map: MlMap, theme: Theme) => {
      if (dead) return; const c = MAP_COLORS[theme];
      map.addImage("hatch", hatch(c), { pixelRatio: 2 });
      for (const k of ["full", "partial", "estimated", "unverified", "live"]) for (const on of [false, true]) map.addImage(`mark-${k}${on ? "-on" : ""}`, markImage(k, on, c), { pixelRatio: 2 });
      map.addImage("warn", warnImage(false, c), { pixelRatio: 2 }); map.addImage("warn-on", warnImage(true, c), { pixelRatio: 2 });
      map.addSource("closures", { type: "geojson", data: EMPTY }); map.addSource("live", { type: "geojson", data: EMPTY });
      for (const l of layers(c)) map.addLayer({ source: "closures", ...l } as unknown as LayerSpecification);
      setProblem(null); setReady((n) => n + 1);
    };
    const start = view ? { bounds: view } : {};
    void createMap(box.current!, label, setup, { cooperativeGestures: embedded, ...start, fitBoundsOptions: { padding: latest.current.pad() } }).then(({ map: created, marker }) => {
      if (dead) { created.remove(); return; }
      m = created; map.current = m; pin.current = marker;
      m.on("error", () => { if (m && !m.isStyleLoaded() && !m.getSource("closures")) setProblem("底圖目前無法載入，封路清單仍可使用。"); });
      const hits = (p: { x: number; y: number }) => {
        if (!m!.getLayer("live")) return [];
        const near = (r: number, layers: string[]) => [...new Set(m!.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers }).flatMap((f) => String(f.properties.ids).split(",")))];
        // 正好點在線上就用那幾筆，沒有才放寬到手指大小；附近都沒有線才算點到區域
        const lines = ["live", "marks", "casing", "area-edge"], exact = near(3, lines);
        return exact.length ? exact : [near(22, lines), near(1, ["area"])].find((x) => x.length) ?? [];
      };
      m.on("click", (e) => { const ids = hits(e.point); setChoices(null); if (ids.length === 1) latest.current.onSelect?.(ids[0]!); else if (ids.length && latest.current.onSelect) setChoices({ ids, x: e.point.x, y: e.point.y }); });
      m.on("movestart", () => setChoices(null));
      m.on("mousemove", (e) => { m!.getCanvas().style.cursor = latest.current.onSelect && hits(e.point).length ? "pointer" : ""; });
    }).catch(() => { if (!dead) setProblem("這個瀏覽器無法顯示地圖，封路清單仍可使用。"); });
    return () => { dead = true; map.current = null; m?.remove(); };
    // 地圖只建立一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("closures") as GeoJSONSource | undefined)?.setData(toGeoJson(items, selected));
    (map.current?.getSource("live") as GeoJSONSource | undefined)?.setData(toPoints(live, selected));
  }, [ready, items, live, selected]);

  const on = ready > 0, target = focus ?? (fitAll ? items.map((i) => i.closure.id).join() : null), spot = live.find((i) => i.id === focus)?.point ?? null, has = !!spot || !!boundsOf(focus ? items.filter((i) => i.closure.id === focus) : items);
  // 選到的那筆關掉時留在原地；換縣市才移動。第一次的範圍在建立地圖時就給了
  const seen = useRef(view);
  useEffect(() => { if (on && view && seen.current !== view) { seen.current = view; map.current?.fitBounds(view, { padding: latest.current.pad(), animate: animate() }); } }, [on, view]);
  useEffect(() => {
    const m = map.current; if (!on || !target || !has || !m) return;
    const at = latest.current.live.find((i) => i.id === focus)?.point, padding = latest.current.pad();
    if (at) { m.easeTo({ center: at, zoom: 12, padding, animate: animate() }); m.once("moveend", () => m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })); return; }
    const now = latest.current.items, b = boundsOf(focus ? now.filter((i) => i.closure.id === focus) : now);
    if (b) m.fitBounds(b, { padding, maxZoom: 15.5, animate: animate() });
  }, [on, target, has, focus]);

  useEffect(() => {
    if (!centerRef) return;
    centerRef.current = () => { const c = map.current?.getCenter(); return c ? [c.lng, c.lat] : undefined; };
    return () => { centerRef.current = null; };
  }, [centerRef]);
  useEffect(() => {
    const m = map.current; if (!on || !place || !m || !pin.current) return;
    const el = document.createElement("div"); el.className = "place-pin"; const text = document.createElement("span"); text.textContent = place.name; el.append(text);
    const mark = pin.current({ element: el, anchor: "bottom" }).setLngLat(place.at).addTo(m), p = latest.current.pad();
    m.easeTo({ center: place.at, zoom: place.zoom, offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], animate: animate() });
    return () => { mark.remove(); };
  }, [on, place]);

  const names = choices ? choices.ids.flatMap((id) => { const i = items.find((x) => x.closure.id === id), l = live.find((x) => x.id === id); return i ? [{ id, title: i.closure.title, note: verdict(i).text }] : l ? [{ id, title: l.title, note: "即時狀況" }] : []; }) : [];
  return (
    <div className="map" data-ready={on || undefined}>
      <div ref={box} className="map-box" />
      {choices && names.length > 0 && <div className="chooser" role="dialog" aria-label={`這裡有 ${names.length} 筆封路`} style={{ "--x": `${Math.round(choices.x)}px`, "--y": `${Math.round(choices.y)}px` } as React.CSSProperties} onKeyDown={(e) => { if (e.key === "Escape") setChoices(null); }}>
        <p><b>這裡有 {names.length} 筆</b><button type="button" aria-label="關閉" onClick={() => setChoices(null)}>✕</button></p>
        <ul>{names.map((n, i) => <li key={n.id}><button type="button" autoFocus={!i} onClick={() => { setChoices(null); onSelect?.(n.id); }}><b>{n.title}</b><small>{n.note}</small></button></li>)}</ul>
      </div>}
      {problem && <p className="map-problem" role="status">{problem}</p>}
    </div>
  );
}
