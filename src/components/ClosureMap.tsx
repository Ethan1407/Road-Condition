"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { FeatureCollection, Position } from "geojson";
import type { GeoJSONSource, Map as MlMap, LayerSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ActiveClosure } from "../lib/closures.ts";
import type { LiveItem } from "../lib/live-types.ts";
import { animate, createMap, type Created } from "../lib/map.ts";

const COLOR = { full: "#c62828", partial: "#d9730d", estimated: "#b85a00", live: "#6b3fa0" };
const LABEL = { full: "全線封閉", partial: "部分管制", estimated: "推測", live: "即時" };

function toGeoJson(items: ActiveClosure[], selected: string | null): FeatureCollection {
  return { type: "FeatureCollection", features: items.flatMap(({ closure: c, segments }) => segments.map((s) => ({
    type: "Feature" as const, geometry: s.segment.geometry,
    properties: { id: c.id, style: s.style, color: COLOR[s.style], area: s.segment.geometry.type.endsWith("Polygon"), unverified: c.verification === "unverified", selected: c.id === selected,
      label: LABEL[s.style] + (c.verification === "unverified" ? "・未確認" : "") },
  }))) };
}
function boundsOf(items: ActiveClosure[]): [number, number, number, number] | null {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  const walk = (c: Position | Position[] | Position[][] | Position[][][]): void => {
    if (typeof c[0] === "number") { const [x, y] = c as Position; b[0] = Math.min(b[0], x!); b[1] = Math.min(b[1], y!); b[2] = Math.max(b[2], x!); b[3] = Math.max(b[3], y!); } else for (const x of c as Position[]) walk(x);
  };
  for (const i of items) for (const s of i.segments) walk(s.segment.geometry.coordinates);
  return b[0] > b[2] ? null : b;
}
/** 很短的封路在全區視野下會看不到，另外放一個圓點 */
function toDots(items: ActiveClosure[], selected: string | null): FeatureCollection {
  return { type: "FeatureCollection", features: items.flatMap((i) => {
    const b = boundsOf([i]);
    if (!b || Math.max(b[2] - b[0], b[3] - b[1]) > 0.02) return []; // 約 2 公里
    const style = i.segments.some((s) => s.style === "full") ? "full" : i.segments[0]!.style;
    return [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] }, properties: { id: i.closure.id, color: COLOR[style], unverified: i.closure.verification === "unverified", selected: i.closure.id === selected } }];
  }) };
}
/** 未確認資料用的灰底斜紋 */
function hatch(): ImageData {
  const n = 16, img = new ImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) img.data.set((x + y) % 8 < 3 ? [84, 98, 107, 235] : [214, 220, 224, 215], (y * n + x) * 4);
  return img;
}
/** 電腦版要避開左上的圖例和下方的時間軸，路線才不會被遮住 */
const paddingFor = (el: HTMLElement, embedded: boolean) => (!embedded && el.clientWidth > 700 ? { top: 40, right: 64, bottom: 140, left: 224 } : 40);
const is = (style: string) => ["==", ["get", "style"], style] as const;
const round = { "line-join": "round", "line-cap": "round" } as const;
const W = (n: number) => ["interpolate", ["linear"], ["zoom"], 9, ["case", ["get", "selected"], n, n * 0.7], 14, ["case", ["get", "selected"], n * 1.9, n * 1.3]];
const LAYERS = [
  { id: "area", type: "fill", filter: ["get", "area"], paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["get", "selected"], 0.28, 0.16] } },
  { id: "area-hatch", type: "fill", filter: ["all", ["get", "area"], ["get", "unverified"]], paint: { "fill-pattern": "hatch", "fill-opacity": 0.22 } },
  { id: "selected", type: "line", filter: ["get", "selected"], layout: round, paint: { "line-color": "#17242d", "line-width": W(11) } },
  { id: "unverified", type: "line", filter: ["all", ["get", "unverified"], ["!", ["get", "area"]]], layout: round, paint: { "line-pattern": "hatch", "line-width": W(9.5) } },
  { id: "solid", type: "line", filter: ["!", is("estimated")], layout: round, paint: { "line-color": ["get", "color"], "line-width": W(5) } },
  // 部分管制多一條白色中線，不靠顏色也能和全線封閉分開
  { id: "partial-core", type: "line", filter: is("partial"), layout: round, paint: { "line-color": "#fff", "line-width": W(1.6) } },
  { id: "estimated-bg", type: "line", filter: is("estimated"), paint: { "line-color": "#fff", "line-width": W(5) } },
  { id: "estimated", type: "line", filter: is("estimated"), paint: { "line-color": ["get", "color"], "line-width": W(4.5), "line-dasharray": [2, 1.1] } },
  { id: "label", type: "symbol", minzoom: 12.5, filter: ["!", ["get", "area"]], layout: { "symbol-placement": "line", "symbol-spacing": 320, "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-offset": [0, 1.3] }, paint: { "text-color": "#17242d", "text-halo-color": "#fff", "text-halo-width": 2 } },
];

const NO_LIVE: LiveItem[] = [];
const toPoints = (live: LiveItem[], selected: string | null): FeatureCollection => ({ type: "FeatureCollection", features: live.flatMap((i) => (i.point ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: i.point }, properties: { id: i.id, label: i.end ? "即時封閉" : "即時通報", selected: i.id === selected } }] : [])) });
type Props = { items: ActiveClosure[]; /** 即時封閉的代表點 */ live?: LiveItem[]; selected?: string | null; onSelect?: (id: string) => void; /** 改變時把地圖移到選到的封路 */ focus?: string | null; fitAll?: boolean; /** 搜尋到的地名：移過去並放標記 */ place?: { name: string; at: [number, number]; zoom: number } | null; /** 目前畫面中心，給搜尋排序用 */ centerRef?: RefObject<(() => [number, number] | undefined) | null>; embedded?: boolean; label: string };

export function ClosureMap({ items, live = NO_LIVE, selected = null, onSelect, focus = null, fitAll = false, place = null, centerRef, embedded = false, label }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), pin = useRef<Created["marker"] | null>(null), latest = useRef({ items, live, selected, onSelect });
  const [ready, setReady] = useState(false), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { latest.current = { items, live, selected, onSelect }; });

  useEffect(() => {
    let dead = false, m: MlMap | undefined;
    void createMap(box.current!, label, { cooperativeGestures: embedded, fitBoundsOptions: { padding: embedded ? 0 : { top: 0, left: 0, right: 0, bottom: box.current!.clientWidth > 700 ? 130 : 0 } } }).then(({ map: created, marker }) => {
      if (dead) { created.remove(); return; }
      m = created; map.current = m; pin.current = marker;
      m.on("error", () => { if (m && !m.isStyleLoaded() && !m.getSource("closures")) setProblem("底圖目前無法載入，封路清單仍可使用。"); });
      m.once("style.load", () => { // 不等圖磚載完：一片卡住時也要看得到路線
        if (!m || dead) return;
        m.addImage("hatch", hatch(), { pixelRatio: 2 });
        m.addSource("closures", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        for (const l of LAYERS) m.addLayer({ ...l, source: "closures" } as unknown as LayerSpecification);
        m.addSource("dots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "dots", type: "circle", source: "dots", maxzoom: 13, paint: { "circle-radius": ["case", ["get", "selected"], 10, 7], "circle-color": ["get", "color"], "circle-stroke-width": 3, "circle-stroke-color": ["case", ["get", "unverified"], "#8d9aa2", "#fff"] } });
        // 即時封閉：紫色圓點加文字，不只靠顏色
        m.addSource("live", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "live", type: "circle", source: "live", paint: { "circle-radius": ["case", ["get", "selected"], 12, 9], "circle-color": COLOR.live, "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
        m.addLayer({ id: "live-label", type: "symbol", source: "live", layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-offset": [0, 1.5], "text-allow-overlap": true }, paint: { "text-color": COLOR.live, "text-halo-color": "#fff", "text-halo-width": 2 } });
        const hits = (p: { x: number; y: number }) => {
          const near = (r: number) => m!.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ["live", "dots", "solid", "estimated-bg", "area"] });
          // 先找手指附近的線，沒有線才算點到區域
          const lines = near(14).filter((f) => !f.properties.area);
          return [...new Set((lines.length ? lines : near(1)).map((f) => String(f.properties.id)))];
        };
        m.on("click", (e) => { const ids = hits(e.point); if (!ids.length) return; const cur = latest.current.selected; latest.current.onSelect?.(ids[(cur ? ids.indexOf(cur) + 1 : 0) % ids.length]!); });
        m.on("mousemove", (e) => { m!.getCanvas().style.cursor = latest.current.onSelect && hits(e.point).length ? "pointer" : ""; });
        setProblem(null); setReady(true);
      });
    }).catch(() => { if (!dead) setProblem("這個瀏覽器無法顯示地圖，封路清單仍可使用。"); });
    return () => { dead = true; map.current = null; m?.remove(); };
    // 地圖只建立一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("closures") as GeoJSONSource | undefined)?.setData(toGeoJson(items, selected));
    (map.current?.getSource("dots") as GeoJSONSource | undefined)?.setData(toDots(items, selected));
    (map.current?.getSource("live") as GeoJSONSource | undefined)?.setData(toPoints(live, selected));
  }, [ready, items, live, selected]);

  const target = focus ?? (fitAll ? items.map((i) => i.closure.id).join() : null), spot = live.find((i) => i.id === focus)?.point ?? null, has = !!spot || !!boundsOf(focus ? items.filter((i) => i.closure.id === focus) : items);
  useEffect(() => {
    if (!ready || !target || !has) return;
    const at = latest.current.live.find((i) => i.id === focus)?.point;
    if (at) { map.current?.easeTo({ center: at, zoom: 12, animate: animate() }); return; }
    const now = latest.current.items, b = boundsOf(focus ? now.filter((i) => i.closure.id === focus) : now);
    const m = map.current;
    if (b && m) m.fitBounds(b, { padding: paddingFor(m.getContainer(), embedded), maxZoom: 15.5, animate: animate() });
  }, [ready, target, has, focus, embedded]);

  useEffect(() => {
    if (!centerRef) return;
    centerRef.current = () => { const c = map.current?.getCenter(); return c ? [c.lng, c.lat] : undefined; };
    return () => { centerRef.current = null; };
  }, [centerRef]);
  useEffect(() => {
    const m = map.current; if (!ready || !place || !m || !pin.current) return;
    const el = document.createElement("div"); el.className = "place-pin"; const text = document.createElement("span"); text.textContent = place.name; el.append(text);
    const mark = pin.current({ element: el, anchor: "bottom" }).setLngLat(place.at).addTo(m);
    m.easeTo({ center: place.at, zoom: place.zoom, animate: animate() });
    return () => { mark.remove(); };
  }, [ready, place]);

  return (
    <div className="map" data-ready={ready || undefined}>
      <div ref={box} className="map-box" />
      {problem && <p className="map-problem" role="status">{problem}</p>}
    </div>
  );
}
