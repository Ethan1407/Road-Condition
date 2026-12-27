// 兩個地圖元件共用的建立流程。
import type { Map as MlMap, MapOptions, Marker, MarkerOptions } from "maplibre-gl";
import { BASEMAP_STYLE, MAP_BOUNDS } from "./config.ts";

export type Created = { map: MlMap; marker: (o: MarkerOptions) => Marker };
export async function createMap(container: HTMLElement, label: string, options: Partial<MapOptions> = {}): Promise<Created> {
  const ml = await import("maplibre-gl");
  ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
  const map = new ml.Map({
    container, style: BASEMAP_STYLE, bounds: MAP_BOUNDS, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    locale: { "CooperativeGesturesHandler.WindowsHelpText": "按住 Ctrl 並捲動滑鼠可縮放地圖", "CooperativeGesturesHandler.MacHelpText": "按住 ⌘ 並捲動可縮放地圖", "CooperativeGesturesHandler.MobileHelpText": "用兩指移動地圖", "NavigationControl.ZoomIn": "放大", "NavigationControl.ZoomOut": "縮小", "Map.Title": label },
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  return { map, marker: (o) => new ml.Marker(o) };
}
export const animate = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
