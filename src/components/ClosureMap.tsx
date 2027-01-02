"use client";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { FeatureCollection } from "geojson";
import type { FilterSpecification, GeoJSONSource, Map as MlMap, LayerSpecification, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { LIVE_NOTE, verdict, type ActiveClosure } from "../lib/closures.ts";
import { roadTag } from "../lib/closure-text.ts";
import { COUNTIES, COUNTY_BOUNDS, type CountyCode } from "../lib/counties.ts";
import { byCounty, countyTags, ISLANDS, TAG_SEEN, tagWidth, type Tag } from "../lib/county-tags.ts";
import type { LiveItem } from "../lib/live-types.ts";
import { blankImage, blankOffset, gapImage, IMAGE, iconOf, iconOffset, signImage, tagImage, TAG_STRETCH, warnImage } from "../lib/map-draw.ts";
import labels from "../lib/map-labels.json" with { type: "json" };
import { boundsOf, LEVELS, lines, SHIFTS, SIGN_SCALE, SIGN_ZOOMS, signs, type Bounds, type SignProps } from "../lib/map-marks.ts";
import { animate, createMap, MAP_COLORS, type Created } from "../lib/map.ts";
import type { BaseState } from "../lib/basemap.ts";
import { BaseNote } from "./BaseNote.tsx";
import { RIDE, rideOf, RIDES, worst, type Ride } from "../lib/ride.ts";
import { currentTheme, type Theme } from "../lib/theme.ts";

const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };
const NAMES = labels.names as number[][];
type Item = { items: ActiveClosure[]; day: string | null; now: number };
/** 線、區域和路牌放在同一個圖資來源，用整數縮放層級切換，放大縮小時不會有一瞬間什麼都沒有 */
function toGeoJson({ items, day, now }: Item, big = 1): FeatureCollection {
  const marks = signs(items, NAMES, (i, s, more) => roadTag(i, s, more, day, now));
  for (const f of marks) { const p = f.properties as SignProps & { icon?: string; off?: [number, number]; block?: [number, number]; to?: [number, number] }, [dx, up] = SHIFTS[p.shift]!; p.icon = iconOf(p); p.off = iconOffset(p); p.block = blankOffset(p); if (p.tag) p.to = [((dx + 15) * SIGN_SCALE.street * big + (p.n > 1 ? 18 : 10)) / TAG_SIZE, (-(17 + up) * SIGN_SCALE.street * big) / TAG_SIZE]; }
  return { type: "FeatureCollection", features: [...lines(items), ...marks] };
}
const TAG_SIZE = 12.5;
const ride = (theme: Theme) => ["match", ["get", "ride"], ...RIDES.slice(0, -1).flatMap((r) => [r, RIDE[r][theme].line]), RIDE.open[theme].line];
/** 看城市 3 px、看街道 5 px；可以騎的細一點。more 是白邊或選取時多出來的寬度 */
const width = (times: number, city: number, street: number) => { const w = (n: number, more: number) => ["case", ["==", ["get", "ride"], "open"], n * 0.6 * times + more, n * times + more]; return ["interpolate", ["linear"], ["zoom"], 12.5, w(3, city), 13.3, w(5, street)]; };
const round = { "line-join": "round", "line-cap": "round" } as const;
const isLine = ["all", ["has", "line"], [">=", ["zoom"], ["get", "from"]]], path = [...isLine, ["!", ["get", "area"]]], area = [...isLine, ["get", "area"]], here = ["all", ["has", "sign"], ["==", ["min", ["zoom"], SIGN_ZOOMS.max], ["get", "z"]]];
const size = (times: number) => ["step", ["zoom"], SIGN_SCALE.city * times, LEVELS.street, SIGN_SCALE.street * times];
/** 一般的和選取的各一組。選取時一般的那組變淡，只改透明度，不用重畫 */
function layers(theme: Theme, picked: boolean) {
  const c = MAP_COLORS[theme], id = (s: string) => (picked ? `picked-${s}` : s), source = picked ? "picked" : "closures", t = picked ? 1.5 : 1, order = { "line-sort-key": ["match", ["get", "ride"], "closed", 3, "caution", 2, "unknown", 1, 0] };
  const sign = { "icon-image": ["get", "icon"], "icon-anchor": "top-left", "icon-offset": ["get", "off"], "icon-size": size(picked ? SIGN_SCALE.picked : 1), "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "rank"] };
  return [
    { id: id("area"), type: "fill", source, filter: area, paint: { "fill-color": ride(theme), "fill-opacity": picked ? 0.22 : 0.12 } },
    ...(picked ? [{ id: "picked-halo", type: "line", source, filter: isLine, layout: round, paint: { "line-color": ride(theme), "line-width": width(t, 12, 14), "line-opacity": 0.32 } }] : []),
    { id: id("casing"), type: "line", source, filter: path, layout: round, paint: { "line-color": ["case", ["get", "live"], c.live, c.paper], "line-width": width(t, 4, 5) } },
    { id: id("edge"), type: "line", source, filter: [...area, ["!", ["get", "dash"]]], layout: round, paint: { "line-color": ride(theme), "line-width": picked ? 3 : 1.5 } },
    { id: id("edge-dash"), type: "line", source, filter: [...area, ["get", "dash"]], paint: { "line-color": ride(theme), "line-width": picked ? 3 : 1.5, "line-dasharray": [3, 2] } },
    { id: id("line"), type: "line", source, filter: [...path, ["!", ["get", "dash"]]], layout: { ...round, ...order }, paint: { "line-color": ride(theme), "line-width": width(t, 0, 0) } },
    { id: id("dash"), type: "line", source, filter: [...path, ["get", "dash"]], layout: order, paint: { "line-color": ride(theme), "line-width": width(t, 0, 0), "line-dasharray": [2, 1.1] } },
    { id: id("tags"), type: "symbol", source, minzoom: LEVELS.street, filter: [...here, ["!=", ["get", "tag"], ""]], layout: { "text-field": ["get", "tag"], "text-font": ["Noto Sans Bold"], "text-size": TAG_SIZE, "text-anchor": "left", "text-justify": "left", "text-offset": ["get", "to"], "text-max-width": 40, "text-line-height": 1.3, "icon-image": "tag", "icon-text-fit": "both", "icon-padding": 0, "text-padding": 1, "symbol-sort-key": ["-", 0, ["get", "rank"]] }, paint: { "text-color": c.ink } },
    { id: id("signs"), type: "symbol", source, filter: here, layout: sign },
    { id: id("block"), type: "symbol", source, filter: here, layout: { ...sign, "icon-image": "blank", "icon-offset": ["get", "block"], "icon-ignore-placement": false, "icon-padding": 0 } },
  ];
}
const liveLayer = (theme: Theme) => { const c = MAP_COLORS[theme]; return { id: "live", type: "symbol", source: "live", layout: { "icon-image": ["case", ["get", "selected"], "warn-on", "warn"], "icon-allow-overlap": true, "icon-ignore-placement": true, "text-field": "大約位置", "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.7], "text-optional": true }, paint: { "text-color": c.live, "text-halo-color": c.paper, "text-halo-width": 2 } }; };
/** 看全台時不畫路牌和線的圖層 */
const BASE = ["area", "casing", "edge", "edge-dash", "line", "dash", "signs", "block"];
/** 縣市標籤是網頁元素，底圖不知道它在哪裡；用透明的圖佔住位置，被蓋到的地名就不會畫出來 */
const GAPS = { id: "gaps", type: "symbol", source: "gaps", maxzoom: LEVELS.city, layout: { "icon-image": ["get", "image"], "icon-allow-overlap": true, "icon-ignore-placement": false, "icon-padding": 2 } };
const DIM: [string, string, number][] = [["area", "fill-opacity", 0.12], ["casing", "line-opacity", 1], ["edge", "line-opacity", 1], ["edge-dash", "line-opacity", 1], ["line", "line-opacity", 1], ["dash", "line-opacity", 1], ["signs", "icon-opacity", 1], ["tags", "icon-opacity", 1], ["tags", "text-opacity", 1]];
/** 底圖上和縣市標籤重複的名稱，看全台時先藏起來 */
const hideNames = (names: string[]) => ["any", [">=", ["zoom"], LEVELS.city], ["!", ["in", ["slice", ["coalesce", ["get", "name:zh-Hant"], ["get", "name:nonlatin"], ["get", "name"], ""], 0, 2], ["literal", names]]]];

const NO_LIVE: LiveItem[] = [];
const toPoints = (live: LiveItem[], selected: string | null): FeatureCollection => ({ type: "FeatureCollection", features: live.flatMap((i) => (i.point ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: i.point }, properties: { ids: i.id, selected: i.id === selected } }] : [])) });
export type Pad = { top: number; right: number; bottom: number; left: number };
type Props = {
  items: ActiveClosure[]; /** 即時封閉的代表點 */ live?: LiveItem[]; selected?: string | null; onSelect?: (id: string) => void; /** 改變時把地圖移到選到的封路 */ focus?: string | null; fitAll?: boolean;
  /** 選縣市時移過去的範圍 */ area?: Bounds | null; /** 被抽屜、圖例擋住的寬度，移動地圖時避開。whole 是看全台，盡量放大 */ pad?: (whole?: boolean) => Pad;
  /** 搜尋到的地名：移過去並放標記 */ place?: { name: string; at: [number, number]; zoom: number } | null; /** 目前畫面中心，給搜尋排序用 */ centerRef?: RefObject<(() => [number, number] | undefined) | null>; embedded?: boolean; label: string;
  /** 看全台時用縣市標籤代替路牌。已選縣市時不用 */ counties?: boolean; /** 清單看的那一天；null 是一段期間，時間要寫日期 */ day?: string | null; now?: number;
};
type Edge = { code: CountyCode; n: number; ride: Ride };
const EVEN = (): Pad => ({ top: 36, right: 36, bottom: 36, left: 36 });

/** 內容真的變了才算新的，父層重畫時地圖不用跟著重算 */
function useStable(items: ActiveClosure[]): ActiveClosure[] {
  const key = items.map((i) => i.closure.id + i.segments.map((s) => `${s.index}@${s.windows.map((w) => w.start + w.end).join()}`).join(";")).join("|"), [kept, keep] = useState({ key, items });
  if (kept.key !== key) { keep({ key, items }); return items; }
  return kept.items;
}
export function ClosureMap({ items: given, live = NO_LIVE, selected = null, onSelect, focus = null, fitAll = false, area: view = null, pad = EVEN, place = null, centerRef, embedded = false, label, counties = false, day = null, now = 0 }: Props) {
  const items = useStable(given);
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), pin = useRef<Created["marker"] | null>(null), latest = useRef({ items, live, selected, onSelect, pad, counties }), tags = useRef(new Map<string, { mark: Marker; el: HTMLButtonElement; tag: Tag }>()), refresh = useRef<() => void>(() => {}), plain = useRef<Record<string, string>>({});
  const [ready, setReady] = useState(0), [problem, setProblem] = useState<string | null>(null), [base0, setBase] = useState<BaseState>("ok"), retry = useRef<() => void>(() => {}), [choices, setChoices] = useState<{ ids: string[]; x: number; y: number } | null>(null), [edges, setEdges] = useState<Edge[]>([]);
  useEffect(() => { latest.current = { items, live, selected, onSelect, pad, counties }; });

  useEffect(() => {
    let dead = false, m: MlMap | undefined;
    const setup = (map: MlMap, theme: Theme) => {
      if (dead) return;
      map.addImage("warn", warnImage(false, theme), IMAGE); map.addImage("warn-on", warnImage(true, theme), IMAGE); map.addImage("blank", blankImage(), IMAGE); map.addImage("tag", tagImage(theme), TAG_STRETCH);
      for (const id of ["closures", "picked", "live", "gaps"]) map.addSource(id, { type: "geojson", data: EMPTY });
      for (const l of [...layers(theme, false), ...layers(theme, true), liveLayer(theme), GAPS]) map.addLayer(l as unknown as LayerSpecification);
      setProblem(null); setReady((n) => n + 1);
    };
    const start = view ? { bounds: view } : {};
    void createMap(box.current!, label, setup, { cooperativeGestures: embedded, ...start, fitBoundsOptions: { padding: latest.current.pad(counties) } }, (s) => { if (!dead) setBase(s); }).then(({ map: created, marker, retry: again }) => {
      if (dead) { created.remove(); return; }
      m = created; map.current = m; pin.current = marker; retry.current = again;
      // 路牌的圖用到才畫。深淺色切換時樣式會重新載入，圖也會重畫
      // 深色底圖的樣式少了幾張圖，補透明的，主控台才不會一直警告
      m.setMissingStyleImageResolver((id) => { if (!m!.hasImage(id)) m!.addImage(id, id.startsWith("sign|") ? signImage(id, currentTheme()) : id.startsWith("gap|") ? gapImage(id) : new ImageData(1, 1), IMAGE); });
      // 縣市標籤：縮放時重新排，放大後等路牌畫好才拿掉
      let frames = 0, step = NaN;
      const placed = tags.current, gaps = () => void (m!.getSource("gaps") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [...placed.values()].filter((p) => p.el.style.visibility !== "hidden").map(({ tag, el }) => ({ type: "Feature", geometry: { type: "Point", coordinates: tag.at }, properties: { image: `gap|${el.offsetWidth || tagWidth(tag.name, tag.n)}|${TAG_SEEN}` } })) });
      const clear = () => { if (!placed.size) return; for (const { mark } of placed.values()) mark.remove(); placed.clear(); gaps(); };
      const layout = (force = false) => {
        const { counties: on, items: now } = latest.current, z = m!.getZoom(); if (!on) { clear(); step = NaN; return; }
        if (z >= LEVELS.city) { step = NaN; return; }
        const q = Math.floor(z * 4) / 4; if (!force && q === step) return; step = q; frames = 0;
        const next = countyTags(now, q), keep = new Set<string>(next.map((t) => t.key)); for (const [k, v] of placed) if (!keep.has(k)) { v.mark.remove(); placed.delete(k); }
        for (const t of next) {
          let p = placed.get(t.key);
          if (!p) {
            const el = document.createElement("button"); el.type = "button"; el.append(document.createElement("span"), document.createElement("b"));
            el.addEventListener("click", (e) => { e.stopPropagation(); goTo(placed.get(t.key)!.tag); });
            p = { el, tag: t, mark: marker({ element: el }).setLngLat(t.at).addTo(m!) }; placed.set(t.key, p);
          }
          p.tag = t; p.mark.setLngLat(t.at); p.el.classList.add("county-tag"); p.el.dataset.ride = t.ride; p.el.children[0]!.textContent = t.name; p.el.children[1]!.textContent = String(t.n); p.el.setAttribute("aria-label", `${t.name} ${t.n} 筆封路，放大`);
        }
        gaps();
      };
      const goTo = (t: Tag) => {
        const b = t.codes.map((c) => COUNTY_BOUNDS[c]).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), cam = m!.cameraForBounds(b, { padding: latest.current.pad() });
        // 一定要比現在大；單一縣市至少放大到看得到路牌
        if (cam) m!.easeTo({ ...cam, zoom: Math.max(cam.zoom ?? 0, t.codes.length > 1 ? m!.getZoom() + 1 : LEVELS.city + 0.05), animate: animate() }); m!.getCanvas().focus({ preventScroll: true });
      };
      const islands = () => {
        const { counties: on, items: now } = latest.current; if (!on || m!.getZoom() >= LEVELS.city) { setEdges((e) => (e.length ? [] : e)); return; }
        const view = m!.getBounds(), key = box.current?.closest(".map-area")?.querySelector(".legend")?.getBoundingClientRect(), frame = m!.getContainer().getBoundingClientRect();
        // 被圖例蓋住的也算看不到
        const hidden = (at: [number, number]) => { const p = m!.project(at), x = p.x + frame.left, y = p.y + frame.top; if (!view.contains(at) || p.x < 34) return true; return !!key && x < key.right + 30 && x > key.left - 30 && y < key.bottom + 14 && y > key.top - 14; };
        const by = byCounty(now), out = ISLANDS.flatMap((code) => { const own = by.get(code), [w, s, e, n] = COUNTY_BOUNDS[code]; return own && hidden([(w + e) / 2, (s + n) / 2]) ? [{ code, n: own.length, ride: worst(own.map(rideOf)) }] : []; });
        for (const code of ISLANDS) { const t = placed.get(code); if (t) t.el.style.visibility = out.some((o) => o.code === code) ? "hidden" : ""; }
        if (placed.size) gaps();
        setEdges((e) => (JSON.stringify(e) === JSON.stringify(out) ? e : out));
      };
      refresh.current = () => { layout(true); islands(); };
      m.on("zoom", () => layout()); m.on("moveend", islands);
      m.on("render", () => { if (placed.size && m!.getZoom() >= LEVELS.city && ++frames > 2 && m!.getSource("closures") && m!.isSourceLoaded("closures")) clear(); });
      const hits = (p: { x: number; y: number }) => {
        if (!m!.getLayer("live")) return [];
        const near = (r: number, layers: string[]) => [...new Set(m!.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers }).flatMap((f) => String(f.properties.ids).split(",")))];
        // 正好點在線上就用那幾筆，沒有才放寬到手指大小；附近都沒有路牌和線才算點到區域
        const main = ["live", "picked-signs", "signs", "picked-casing", "casing", "picked-edge", "edge", "edge-dash"], exact = near(3, main);
        return exact.length ? exact : [near(22, main), near(1, ["area"])].find((x) => x.length) ?? [];
      };
      m.on("click", (e) => { const ids = hits(e.point); setChoices(null); if (ids.length === 1) latest.current.onSelect?.(ids[0]!); else if (ids.length && latest.current.onSelect) setChoices({ ids, x: e.point.x, y: e.point.y }); });
      m.on("movestart", () => setChoices(null));
      m.on("mousemove", (e) => { m!.getCanvas().style.cursor = latest.current.onSelect && hits(e.point).length ? "pointer" : ""; });
    }).catch(() => { if (!dead) setProblem("這個瀏覽器無法顯示地圖，封路清單仍可使用。"); });
    return () => { dead = true; map.current = null; m?.remove(); };
    // 地圖只建立一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const base = useMemo(() => toGeoJson({ items, day, now }), [items, day, now]);
  useEffect(() => { if (ready) (map.current?.getSource("closures") as GeoJSONSource | undefined)?.setData(base); }, [ready, base]);
  useEffect(() => {
    const m = map.current; if (!ready || !m?.getLayer("signs")) return;
    const mine = items.filter((i) => i.closure.id === selected); (m.getSource("picked") as GeoJSONSource | undefined)?.setData(toGeoJson({ items: mine, day, now }, SIGN_SCALE.picked));
    for (const [id, key, full] of DIM) m.setPaintProperty(id, key as "line-opacity", mine.length ? full * 0.4 : full);
  }, [ready, items, selected, day, now]);
  useEffect(() => { if (ready) (map.current?.getSource("live") as GeoJSONSource | undefined)?.setData(toPoints(live, selected)); }, [ready, live, selected]);
  useEffect(() => {
    const m = map.current; if (!ready || !m?.getLayer("signs")) return;
    for (const id of BASE) m.setLayerZoomRange(id, counties ? LEVELS.city : 0, 24);
    refresh.current();
    const names = counties ? [...new Set(["臺灣", ...[...byCounty(items).keys()].map((c) => COUNTIES[c].slice(0, 2))])].sort() : [];
    for (const l of m.getStyle().layers) if (l.type === "symbol" && "source-layer" in l && l["source-layer"] === "place") {
      const old = (plain.current[l.id] ??= JSON.stringify(l.filter ?? true)); m.setFilter(l.id, names.length ? (["all", JSON.parse(old), hideNames(names)] as unknown as FilterSpecification) : (JSON.parse(old) as FilterSpecification));
    }
  }, [ready, counties, items]);

  const on = ready > 0, target = focus ?? (fitAll ? items.map((i) => i.closure.id).join() : null), spot = live.find((i) => i.id === focus)?.point ?? null, has = !!spot || !!boundsOf(focus ? items.filter((i) => i.closure.id === focus) : items);
  // 選到的那筆關掉時留在原地；換縣市才移動。第一次的範圍在建立地圖時就給了
  const seen = useRef(view);
  useEffect(() => { if (on && view && seen.current !== view) { seen.current = view; map.current?.fitBounds(view, { padding: latest.current.pad(latest.current.counties), animate: animate() }); } }, [on, view]);
  useEffect(() => {
    const m = map.current; if (!on || !target || !has || !m) return;
    const at = latest.current.live.find((i) => i.id === focus)?.point, padding = latest.current.pad();
    if (at) { m.easeTo({ center: at, zoom: 12, padding, animate: animate() }); m.once("moveend", () => m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })); return; }
    const now = latest.current.items, b = boundsOf(focus ? now.filter((i) => i.closure.id === focus) : now);
    // 只有代表點的即時封閉：不放到最大，才看得出在哪一帶
    if (b) m.fitBounds(b, { padding, maxZoom: b[0] === b[2] && b[1] === b[3] ? 12 : 15.5, animate: animate() });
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

  const names = choices ? choices.ids.flatMap((id) => { const i = items.find((x) => x.closure.id === id), l = live.find((x) => x.id === id); return i ? [{ id, title: i.closure.title, note: i.closure.verification === "live" ? `即時：${LIVE_NOTE}` : verdict(i).text }] : l ? [{ id, title: l.title, note: "坍方通報，大約位置" }] : []; }) : [];
  return (
    <div className="map" data-ready={on || undefined}>
      <div ref={box} className="map-box" />
      {edges.length > 0 && <div className="edges" role="group" aria-label="畫面外的縣市">{edges.map((e) => <button key={e.code} type="button" className="county-tag" data-ride={e.ride} aria-label={`${COUNTIES[e.code].slice(0, 2)} ${e.n} 筆封路，移過去`} onClick={() => map.current?.fitBounds(COUNTY_BOUNDS[e.code], { padding: latest.current.pad(), animate: animate() })}><span>{COUNTIES[e.code].slice(0, 2)}</span><b>{e.n}</b></button>)}</div>}
      {choices && names.length > 0 && <div className="chooser" role="dialog" aria-label={`這裡有 ${names.length} 筆封路`} style={{ "--x": `${Math.round(choices.x)}px`, "--y": `${Math.round(choices.y)}px` } as React.CSSProperties} onKeyDown={(e) => { if (e.key === "Escape") setChoices(null); }}>
        <p><b>這裡有 {names.length} 筆</b><button type="button" aria-label="關閉" onClick={() => setChoices(null)}>✕</button></p>
        <ul>{names.map((n, i) => <li key={n.id}><button type="button" autoFocus={!i} onClick={() => { setChoices(null); onSelect?.(n.id); }}><b>{n.title}</b><small>{n.note}</small></button></li>)}</ul>
      </div>}
      {!problem && base0 === "plain" && <BaseNote retry={() => retry.current()} />}
      {problem && <p className="map-problem" role="status">{problem}</p>}
    </div>
  );
}
