// 兩個地圖元件共用的建立流程。
import type { LayerSpecification, Map as MlMap, MapOptions, Marker, MarkerOptions } from "maplibre-gl";
import { basemap, type BaseState } from "./basemap.ts";
import { TAIWAN_BOUNDS } from "./counties.ts";
import { BASE_SOURCE, BASE_WAIT_MS } from "./config.ts";
import { currentTheme, type Theme } from "./theme.ts";

/** 地圖上其他東西的顏色；封路的顏色在 ride.ts。深色底圖要用較亮的顏色才看得清楚 */
export const MAP_COLORS = {
  light: { live: "#6b3fa0", route: "#1f4fa3", outside: "#6d7a82", ink: "#17242d", paper: "#ffffff" },
  dark: { live: "#c9a6ff", route: "#7fb0ff", outside: "#9aa7af", ink: "#f2f6f8", paper: "#12191e" },
} as const satisfies Record<Theme, object>;

export type Created = { map: MlMap; marker: (o: MarkerOptions) => Marker; /** 重新載入底圖 */ retry: () => void };
/** setup 在每次底圖樣式載好時執行：第一次建立，和之後切換深淺色 */
export async function createMap(container: HTMLElement, label: string, setup: (map: MlMap, theme: Theme) => void, options: Partial<MapOptions> = {}, /** 底圖能不能用，改變時通知 */ onBase: (s: BaseState) => void = () => {}): Promise<Created> {
  const first = basemap(currentTheme()), ml = await import("maplibre-gl");
  ml.setWorkerUrl(`/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`); // 網址含版本，升級後不會用到瀏覽器存下的舊檔
  let theme = currentTheme(), now = await first, want = 0, gone = false; if (now.theme !== theme) now = await basemap(theme);
  const map = new ml.Map({
    container, style: now.style, bounds: TAIWAN_BOUNDS, minZoom: 4, fadeDuration: 0, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    locale: { "CooperativeGesturesHandler.WindowsHelpText": "按住 Ctrl 並捲動滑鼠可縮放地圖", "CooperativeGesturesHandler.MacHelpText": "按住 ⌘ 並捲動可縮放地圖", "CooperativeGesturesHandler.MobileHelpText": "用兩指移動地圖", "NavigationControl.ZoomIn": "放大", "NavigationControl.ZoomOut": "縮小", "AttributionControl.ToggleAttribution": "地圖資料來源", "AttributionControl.MapFeedback": "回報地圖問題", "Map.Title": label },
    ...options,
  });
  Object.assign(container, { map }); // 給瀏覽器測試用：移動到指定的縮放層級、檢查畫出來的東西
  map.touchZoomRotate.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  // 不等圖磚載完：一片卡住時也要看得到路線
  let tiles = false, watch: ReturnType<typeof setTimeout> | undefined;
  map.on("style.load", () => { if (now.state === "ok") { chineseLabels(map); if (theme === "dark") brighten(map); } setup(map, theme); tiles = false; clearTimeout(watch); onBase(now.state); if (now.state === "ok") watch = setTimeout(stuck, BASE_WAIT_MS); });
  const apply = (b: Awaited<ReturnType<typeof basemap>>) => { if (gone) return; now = b; theme = b.theme; map.setStyle(b.style, { diff: false }); };
  const load = async (t: Theme, plain = false) => { const n = ++want, b = await basemap(t, plain); if (n === want) apply(b); };
  // 樣式載到了，但圖磚一片都沒來：換成簡易底圖。已經有圖磚時不換，只提醒，畫面上的封路線不受影響
  const stuck = () => { if (!tiles && !gone && now.state === "ok") void load(theme, true); };
  const isBase = (e: object) => "sourceId" in e && e.sourceId === BASE_SOURCE;
  map.on("error", (e) => { if (now.state !== "ok" || !isBase(e)) return; if (tiles) onBase("plain"); else { clearTimeout(watch); watch = setTimeout(stuck, 300); } });
  map.on("sourcedata", (e) => { if (isBase(e) && e.tile && (e.tile as { state?: string }).state === "loaded") { if (!tiles) clearTimeout(watch); tiles = true; onBase("ok"); } });
  const retry = () => void load(theme);
  const change = () => { const t = currentTheme(); if (t !== theme) void load(t); }, back = () => { if (now.state !== "ok") retry(); };
  window.addEventListener("themechange", change); window.addEventListener("online", back); map.on("remove", () => { gone = true; clearTimeout(watch); window.removeEventListener("themechange", change); window.removeEventListener("online", back); });
  return { map, marker: (o) => new ml.Marker(o), retry };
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
