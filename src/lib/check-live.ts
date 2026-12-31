// 即時狀況只有代表點，不能當成「會遇到」。路線經過附近時另外提醒。
import { meters, type LngLat } from "./gpx.ts";
import type { LiveItem } from "./live-types.ts";
export const NEAR_LIVE_M = 300;
export type NearLive = { item: LiveItem; meters: number; atM: number };
export function liveNear(pieces: LngLat[][], items: LiveItem[]): NearLive[] {
  const points = items.filter((i) => i.point), out = new Map<string, NearLive>(); if (!points.length) return [];
  let run = 0;
  for (const line of pieces) line.forEach((p, i) => {
    if (i) run += meters(line[i - 1]!, p);
    for (const item of points) { const q = item.point!; if (Math.abs(p[1] - q[1]) > 0.004 || Math.abs(p[0] - q[0]) > 0.004) continue; const m = meters(p, q), old = out.get(item.id); if (m <= NEAR_LIVE_M && (!old || m < old.meters)) out.set(item.id, { item, meters: Math.round(m), atM: run }); }
  });
  return [...out.values()].sort((a, b) => a.atM - b.atM);
}
