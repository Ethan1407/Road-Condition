// 兩個地圖元件共用的建立流程。
import type { LayerSpecification, Map as MlMap, MapOptions, Marker, MarkerOptions } from "maplibre-gl";
import { BASEMAP_STYLE } from "./config.ts";
import { TAIWAN_BOUNDS } from "./counties.ts";
import { currentTheme, type Theme } from "./theme.ts";

/** 地圖上的顏色。深色底圖要用較亮的顏色才看得清楚，意義不變 */
export const MAP_COLORS = {
  light: { full: "#c62828", partial: "#d9730d", estimated: "#b85a00", live: "#6b3fa0", route: "#1f4fa3", outside: "#6d7a82", ink: "#17242d", paper: "#ffffff", hatch: ["#54626b", "#d6dce0"] },
  dark: { full: "#ff6258", partial: "#ff9d3c", estimated: "#ffb25e", live: "#c9a6ff", route: "#7fb0ff", outside: "#9aa7af", ink: "#f2f6f8", paper: "#12191e", hatch: ["#c3ced5", "#4a5962"] },
} as const satisfies Record<Theme, object>;

export type Created = { map: MlMap; marker: (o: MarkerOptions) => Marker };
/** setup 在每次底圖樣式載好時執行：第一次建立，和之後切換深淺色 */
export async function createMap(container: HTMLElement, label: string, setup: (map: MlMap, theme: Theme) => void, options: Partial<MapOptions> = {}): Promise<Created> {
  const ml = await import("maplibre-gl");
  ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
  let theme = currentTheme();
  const map = new ml.Map({
    container, style: BASEMAP_STYLE[theme], bounds: TAIWAN_BOUNDS, minZoom: 4, fadeDuration: 0, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    locale: { "CooperativeGesturesHandler.WindowsHelpText": "按住 Ctrl 並捲動滑鼠可縮放地圖", "CooperativeGesturesHandler.MacHelpText": "按住 ⌘ 並捲動可縮放地圖", "CooperativeGesturesHandler.MobileHelpText": "用兩指移動地圖", "NavigationControl.ZoomIn": "放大", "NavigationControl.ZoomOut": "縮小", "Map.Title": label },
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  map.on("style.load", () => { chineseLabels(map); if (theme === "dark") brighten(map); setup(map, theme); }); // 不等圖磚載完：一片卡住時也要看得到路線
  const change = () => { const t = currentTheme(); if (t === theme) return; theme = t; map.setStyle(BASEMAP_STYLE[t], { diff: false }); };
  window.addEventListener("themechange", change); map.on("remove", () => window.removeEventListener("themechange", change));
  return { map, marker: (o) => new ml.Marker(o) };
}
/** 底圖預設把中英文疊在一起，改成只顯示中文；沒有中文名稱才顯示原文 */
function chineseLabels(map: MlMap) {
  for (const l of map.getStyle().layers as LayerSpecification[]) if (l.type === "symbol" && JSON.stringify(l.layout?.["text-field"] ?? "").includes("name")) map.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:zh-Hant"], ["get", "name:nonlatin"], ["get", "name"], ["get", "name:latin"]]);
}
/** 深色底圖原本的路和字太暗，調亮到看得清楚 */
function brighten(map: MlMap) {
  for (const l of map.getStyle().layers as LayerSpecification[]) {
    if (l.type === "symbol") { map.setPaintProperty(l.id, "text-color", "#b9c4cb"); map.setPaintProperty(l.id, "text-halo-color", "#0c0c0c"); map.setPaintProperty(l.id, "text-halo-width", 1.2); }
    else if (l.type === "line" && "source-layer" in l && l["source-layer"] === "transportation") map.setPaintProperty(l.id, "line-color", /motorway|trunk|major|primary/.test(l.id) ? "#4c5a64" : "#333d44");
  }
}
export const animate = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
