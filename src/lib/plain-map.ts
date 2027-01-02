// 內建的簡易底圖。界線檔 259 KB，只有底圖載不到時才下載，不要在別處直接 import。
import type { StyleSpecification } from "maplibre-gl";
import { COUNTIES, COUNTY_CODES, type CountyCode } from "./counties.ts";
import borders from "./counties.json" with { type: "json" };
import labels from "./map-labels.json" with { type: "json" };
import type { Theme } from "./theme.ts";

const COLORS = { light: { sea: "#dfe7eb", land: "#f7f8f8", line: "#a9b6bd", text: "#50606a" }, dark: { sea: "#0c1114", land: "#1a2329", line: "#46555f", text: "#b9c4cb" } } as const;
const rings = borders as unknown as Record<CountyCode, [number, number][][]>, spots = labels.spots as unknown as Record<CountyCode, [number, number][]>;
export function plainStyle(theme: Theme): StyleSpecification {
  const c = COLORS[theme];
  return {
    version: 8, sources: {
      counties: { type: "geojson", attribution: "縣市界線：內政部國土測繪中心", data: { type: "FeatureCollection", features: COUNTY_CODES.map((k) => ({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: rings[k].map((r) => [r]) } })) } },
      names: { type: "geojson", data: { type: "FeatureCollection", features: COUNTY_CODES.flatMap((k) => (spots[k]?.[0] ? [{ type: "Feature" as const, properties: { name: COUNTIES[k] }, geometry: { type: "Point" as const, coordinates: spots[k][0]! } }] : [])) } },
    },
    layers: [
      { id: "sea", type: "background", paint: { "background-color": c.sea } },
      { id: "land", type: "fill", source: "counties", paint: { "fill-color": c.land } },
      { id: "border", type: "line", source: "counties", paint: { "line-color": c.line, "line-width": 1 } },
      // 看全台時有縣市標籤，放大後才寫名稱
      { id: "county-names", type: "symbol", source: "names", minzoom: 8, layout: { "text-field": ["get", "name"], "text-size": 15 }, paint: { "text-color": c.text, "text-halo-color": c.land, "text-halo-width": 1.5 } },
    ],
  };
}
