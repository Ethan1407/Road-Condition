"use client";
import { useEffect, useRef, useState } from "react";
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, LngLatBoundsLike, Map as MlMap, LayerSpecification, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LngLat } from "../lib/gpx.ts";
import { animate, createMap, MAP_COLORS, type Created } from "../lib/map.ts";
import type { Theme } from "../lib/theme.ts";
import type { GroupView, RouteInfo } from "../workers/check.worker.ts";

const round = { "line-join": "round", "line-cap": "round" };
const kind = (k: string) => ["==", ["get", "kind"], k];
const layers = (c: (typeof MAP_COLORS)[Theme]) => [
  { id: "casing", type: "line", layout: round, paint: { "line-color": "#fff", "line-width": 9 } },
  { id: "route", type: "line", filter: kind("route"), layout: round, paint: { "line-color": c.route, "line-width": 5 } },
  { id: "outside", type: "line", filter: kind("outside"), paint: { "line-color": c.outside, "line-width": 5, "line-dasharray": [0.6, 0.6] } },
  { id: "confirm-bg", type: "line", filter: kind("confirm"), paint: { "line-color": "#fff", "line-width": 9 } },
  { id: "confirm", type: "line", filter: kind("confirm"), paint: { "line-color": "#b85a00", "line-width": 6, "line-dasharray": [2, 1] } },
  { id: "hit", type: "line", filter: kind("hit"), layout: round, paint: { "line-color": c.full, "line-width": 7 } },
];
const feature = (k: string, coordinates: LngLat[]) => ({ type: "Feature" as const, properties: { kind: k }, geometry: { type: "LineString" as const, coordinates } });
/** 去程和回程重疊時，兩條虛線會互相填滿變成像實線，所以同一處只畫一次 */
function withoutOverlap(lines: LngLat[][]): LngLat[][] {
  const drawn = new Map<string, [line: number, index: number]>(), out: LngLat[][] = [], cell = (v: number) => Math.round(v * 1e4); // 約 10 公尺
  lines.forEach((line, k) => {
    let part: LngLat[] = [];
    line.forEach((p, i) => {
      const x = cell(p[0]), y = cell(p[1]); let seen = false;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const d = drawn.get(`${x + dx},${y + dy}`); if (d && (d[0] !== k || i - d[1] > 10)) seen = true; }
      if (seen) { if (part.length > 1) out.push(part); part = []; return; }
      part.push(p); drawn.set(`${x},${y}`, [k, i]);
    });
    if (part.length > 1) out.push(part);
  });
  return out;
}
function toGeoJson(route: RouteInfo, shown: GroupView[]): FeatureCollection {
  return { type: "FeatureCollection", features: [...route.pieces.map((p) => feature("route", p)), ...route.outside.map((o) => feature("outside", o.line)), ...(["confirm", "hit"] as const).flatMap((r) => withoutOverlap(shown.filter((g) => g.result === r).flatMap((g) => g.lines)).map((l) => feature(r, l)))] };
}
function bounds(lines: LngLat[][]): LngLatBoundsLike | null {
  let w = 180, s = 90, e = -180, n = -90;
  for (const l of lines) for (const [x, y] of l) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return w > e ? null : [w, s, e, n];
}

/** shown 是要編號標在地圖上的封路，順序和清單相同；focus 改變時移到那些線段 */
export function RouteMap({ route, shown, focus, onSelect }: { route: RouteInfo; shown: GroupView[]; focus: { lines: LngLat[][] } | null; onSelect: (index: number) => void }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), make = useRef<Created["marker"] | null>(null), select = useRef(onSelect);
  const [ready, setReady] = useState(0), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { select.current = onSelect; });
  useEffect(() => {
    let dead = false, m: MlMap | undefined;
    void createMap(box.current!, "你的路線和封路", (map, theme) => {
      if (dead) return;
      map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      for (const l of layers(MAP_COLORS[theme])) map.addLayer({ ...l, source: "route" } as unknown as LayerSpecification);
      setProblem(null); setReady((n) => n + 1);
    }).then((c) => {
      if (dead) { c.map.remove(); return; }
      m = c.map; map.current = m; make.current = c.marker;
      m.on("error", () => { if (m && !m.isStyleLoaded() && !m.getSource("route")) setProblem("底圖目前無法載入，檢查結果仍可使用。"); });
    }).catch(() => { if (!dead) setProblem("這個瀏覽器無法顯示地圖，檢查結果仍可使用。"); });
    return () => { dead = true; map.current = null; m?.remove(); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("route") as GeoJSONSource | undefined)?.setData(toGeoJson(route, shown));
    // 標記只是輔助，鍵盤和螢幕閱讀器使用清單裡的按鈕
    const markers: Marker[] = shown.map((g, i) => {
      const el = document.createElement("div"), dot = document.createElement("span");
      el.className = "marker"; el.setAttribute("aria-hidden", "true"); dot.className = `no ${g.result}`; dot.textContent = String(i + 1); el.append(dot);
      el.addEventListener("click", () => select.current(i));
      return make.current!({ element: el }).setLngLat(g.lines[0]![0]!).addTo(map.current!);
    });
    return () => markers.forEach((k) => k.remove());
  }, [ready, route, shown]);

  const on = ready > 0;
  useEffect(() => {
    const b = on && bounds(focus ? focus.lines : route.pieces);
    if (b) map.current?.fitBounds(b, { padding: 44, maxZoom: 16, animate: animate() });
  }, [on, route, focus]);

  return (
    <div className="map" data-ready={ready > 0 || undefined}><div ref={box} className="map-box" />
      <ul className="legend route-legend"><li><i className="ln route" aria-hidden="true" />你的路線</li>{shown.some((g) => g.result === "hit") && <li><i className="ln" aria-hidden="true" />會遇到</li>}{shown.some((g) => g.result === "confirm") && <li><i className="ln estimated" aria-hidden="true" />請確認</li>}{route.outside.length > 0 && <li><i className="ln outside" aria-hidden="true" />沒有資料</li>}</ul>
      {problem && <p className="map-problem" role="status">{problem}</p>}
    </div>
  );
}
