"use client";
import { useEffect, useRef, useState } from "react";
import type { Feature, Geometry } from "geojson";
import type { GeoJSONSource, LayerSpecification, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { DraftSegment } from "../../lib/draft.ts";
import type { LngLat } from "../../lib/gpx.ts";
import { BASEMAP_STYLE } from "../../lib/config.ts";
import { animate, createMap } from "../../lib/map.ts";

export type Drawing = { parts: LngLat[][]; points: LngLat[] } | null;
const kind = (k: string) => ["==", ["get", "kind"], k], line = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString", "Polygon", "MultiPolygon"]]];
const LAYERS = [
  { id: "fill", type: "fill", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": "#0b5a6b", "fill-opacity": ["case", kind("active"), 0.22, 0.1] } },
  { id: "other", type: "line", filter: ["all", line, kind("other")], paint: { "line-color": "#5b7f97", "line-width": 4 } },
  { id: "active-bg", type: "line", filter: ["all", line, kind("active")], paint: { "line-color": "#fff", "line-width": 11 } },
  { id: "active", type: "line", filter: ["all", line, kind("active")], paint: { "line-color": "#0b5a6b", "line-width": 6 } },
  { id: "candidate", type: "line", filter: ["all", line, kind("candidate")], paint: { "line-color": "#b85a00", "line-width": 6, "line-dasharray": [2, 1] } },
  { id: "draw", type: "line", filter: ["all", line, kind("draw")], paint: { "line-color": "#c62828", "line-width": 5 } },
  { id: "dots", type: "circle", filter: kind("dot"), paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#c62828", "circle-stroke-width": 3 } },
  { id: "labels", type: "symbol", filter: ["has", "label"], layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 14, "text-allow-overlap": true, "text-offset": [0, -1] }, paint: { "text-color": "#17242d", "text-halo-color": "#fff", "text-halo-width": 3 } },
];
const f = (geometry: Geometry, properties: Record<string, unknown>): Feature => ({ type: "Feature", geometry, properties });
type Geo = NonNullable<DraftSegment["geometry"]>;
const flat = (g: Geo): LngLat[] => (g.type === "LineString" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat(2) : g.coordinates.flat());

type Props = { segments: DraftSegment[]; active: number | null; drawing: Drawing; onPoint: (p: LngLat) => void; onSegment: (i: number) => void; onCandidate: (i: number) => void };
export function ReviewMap({ segments, active, drawing, onPoint, onSegment, onCandidate }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), latest = useRef({ drawing, onPoint, onSegment, onCandidate });
  const [ready, setReady] = useState(false), [problem, setProblem] = useState(false);
  useEffect(() => { latest.current = { drawing, onPoint, onSegment, onCandidate }; });
  useEffect(() => {
    let dead = false, m: MlMap | undefined;
    void createMap(box.current!, "草稿的路段", () => {}, { doubleClickZoom: false, style: BASEMAP_STYLE.light }).then((c) => {
      if (dead) { c.map.remove(); return; }
      m = c.map; map.current = m;
      const start = () => { // 不等圖磚載完：一片卡住時也要看得到路線
        if (!m || dead) return;
        m.addSource("review", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        for (const l of LAYERS) m.addLayer({ ...l, source: "review" } as unknown as LayerSpecification);
        m.on("click", (e) => {
          const now = latest.current;
          if (now.drawing) { now.onPoint([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]); return; }
          const r = 8, hit = m!.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ["candidate", "active", "other", "fill"] })[0]?.properties;
          if (hit?.kind === "candidate") now.onCandidate(Number(hit.index)); else if (hit) now.onSegment(Number(hit.index));
        });
        setReady(true);
      };
      if (m.isStyleLoaded()) start(); else m.once("style.load", start);
    }).catch(() => { if (!dead) setProblem(true); });
    return () => { dead = true; map.current = null; m?.remove(); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const out: Feature[] = [];
    segments.forEach((s, i) => {
      if (s.geometry) out.push(f(s.geometry, { kind: i === active ? "active" : "other", index: i }));
      if (i !== active || drawing) return;
      if (s.geometry?.type === "LineString") { const c = s.geometry.coordinates; out.push(f({ type: "Point", coordinates: c[0]! }, { label: "起" }), f({ type: "Point", coordinates: c.at(-1)! }, { label: "終" })); }
      if (!s.geometry) s.candidates?.forEach((c, k) => { const p = flat(c.geometry); out.push(f(c.geometry, { kind: "candidate", index: k }), f({ type: "Point", coordinates: p[p.length >> 1]! }, { label: c.label })); });
    });
    if (drawing) { for (const p of drawing.parts) if (p.length > 1) out.push(f({ type: "LineString", coordinates: p }, { kind: "draw" })); for (const p of drawing.points) out.push(f({ type: "Point", coordinates: p }, { kind: "dot" })); }
    (map.current?.getSource("review") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: out });
  }, [ready, segments, active, drawing]);
  useEffect(() => { const c = map.current?.getCanvas(); if (c) c.style.cursor = drawing ? "crosshair" : ""; }, [ready, drawing]);

  // 換路段時移過去；畫線途中不要移動畫面
  const seg = active === null ? null : segments[active], focus = JSON.stringify([active, seg?.geometry ? "line" : seg?.candidates?.length ?? 0]);
  useEffect(() => {
    if (!ready || latest.current.drawing) return;
    const own = seg ? (seg.geometry ? flat(seg.geometry) : (seg.candidates ?? []).flatMap((c) => flat(c.geometry))) : [], pts = own.length ? own : segments.flatMap((s) => (s.geometry ? flat(s.geometry) : []));
    if (!pts.length) return;
    const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]);
    map.current?.fitBounds([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], { padding: 50, maxZoom: 16.5, animate: animate() });
    // 只在換路段或第一次有線時移動
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focus]);
  return <div className="map" data-ready={ready || undefined}><div ref={box} className="map-box" />{problem && <p className="map-problem">這個瀏覽器無法顯示地圖。</p>}</div>;
}
