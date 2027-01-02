// 看全台時的縣市標籤。純計算：放在縣市裡面、不互相重疊，擠不下才合併成一區。
import type { ActiveClosure } from "./closures.ts";
import { COUNTIES, regionOf, REGION_TEXT, type CountyCode, type Region } from "./counties.ts";
import data from "./map-labels.json" with { type: "json" };
import { pixel } from "./map-marks.ts";
import { rideOf, worst, type Ride } from "./ride.ts";

export type Tag = { key: CountyCode | Region; codes: CountyCode[]; name: string; n: number; ride: Ride; at: [number, number] };
/** 底圖上的城市名稱；沒有標籤的城市要避開，才不會被蓋住 */
const CITIES = (data.names as (number | string)[][]).filter((n) => n[3] === 0) as unknown as [number, number, number, number, string][];
const SPOTS = data.spots as unknown as Record<CountyCode, [number, number][]>;
/** 在最外面的縣市不合併：離本島太遠，合併後位置會不對 */
export const ISLANDS: CountyCode[] = ["kinmen", "lienchiang", "penghu"];
/** 手指點的範圍，看得見的只有 28 像素高。用這個高度排開，相鄰標籤才不會互搶 */
export const TAG_H = 44;
/** 看得見的高度，用來決定遮住底下哪些地名 */
export const TAG_SEEN = 30;
export const tagWidth = (name: string, n: number) => name.length * 15 + String(n).length * 9 + 26;
/** 每個縣市有哪些封路。跨縣市的每個縣市都算一筆 */
export function byCounty(items: ActiveClosure[]): Map<CountyCode, ActiveClosure[]> { const m = new Map<CountyCode, ActiveClosure[]>(); for (const i of items) for (const c of i.closure.city) m.set(c, [...(m.get(c) ?? []), i]); return m; }

export function countyTags(items: ActiveClosure[], zoom: number): Tag[] {
  const by = byCounty(items), make = (key: Tag["key"], codes: CountyCode[], name: string): Omit<Tag, "at"> => { const own = [...new Map(codes.flatMap((c) => by.get(c)!).map((i) => [i.closure.id, i])).values()]; return { key, codes, name, n: own.length, ride: worst(own.map(rideOf)) }; };
  const merged = new Set<Region>();
  for (;;) {
    const units = new Map<string, { tag: Omit<Tag, "at">; spots: [number, number][]; region: Region | null }>();
    for (const c of by.keys()) {
      const r = regionOf(c), name = COUNTIES[c].slice(0, 2);
      // 新竹、嘉義各有市和縣，少一個字會分不出來
      const full = /^(新竹|嘉義)/.test(name) ? COUNTIES[c] : name;
      if (!merged.has(r)) units.set(c, { tag: make(c, [c], full), spots: SPOTS[c], region: ISLANDS.includes(c) ? null : r });
      else if (!units.has(r)) { const codes = [...by.keys()].filter((x) => regionOf(x) === r).sort((a, b) => by.get(b)!.length - by.get(a)!.length); units.set(r, { tag: make(r, codes, REGION_TEXT[r]), spots: codes.flatMap((x) => SPOTS[x]), region: null }); }
    }
    // 可以放的地方少的先放；放不下就回頭換前一個的位置，真的都不行才合併
    const list = [...units.values()].sort((a, b) => extent(a.spots) - extent(b.spots)), size = list.map(({ tag }) => [tagWidth(tag.name, tag.n) + 4, TAG_H + 1] as const), points = list.map((u) => u.spots.map((p) => pixel(p, zoom)));
    const shown = new Set([...by.keys()].map((c) => COUNTIES[c].slice(0, 2))), walls = CITIES.filter((c) => !shown.has(c[4])).map((c) => pixel([c[0], c[1]], zoom));
    const at: number[] = []; let deepest = 0, tries = 0, open: number[][] = [];
    const free = (i: number, k: number) => at.every((m, j) => { const [x, y] = points[i]![k]!, [u, v] = points[j]![m]!; return Math.abs(x - u) >= (size[i]![0] + size[j]![0]) / 2 || Math.abs(y - v) >= (size[i]![1] + size[j]![1]) / 2; });
    const place = (i: number): boolean => { if (i === list.length) return true; deepest = Math.max(deepest, i); if (++tries > 4000) return false; for (const k of open[i]!) if (free(i, k)) { at.push(k); if (place(i + 1)) return true; at.length = i; } return false; };
    const all = points.map((p) => p.map((_, k) => k)), clear = all.map((ks, i) => ks.filter((k) => walls.every(([u, v]) => Math.abs(points[i]![k]![0] - u) >= size[i]![0] / 2 + 20 || v - points[i]![k]![1] >= size[i]![1] / 2 + 18 || points[i]![k]![1] - v >= size[i]![1] / 2 + 2)));
    // 先試不蓋到城市名稱的位置；會因此放不下的話，寧可蓋住名稱也不要合併
    for (const choice of [clear.map((c, i) => (c.length ? c : all[i]!)), all]) { open = choice; at.length = 0; tries = 0; deepest = 0; if (place(0)) break; }
    if (at.length === list.length) return list.map((u, i) => ({ ...u.tag, at: u.spots[at[i]!]! }));
    // 合併卡住的那一區；那一區已經合併過，就換還沒合併、縣市最多的一區
    const stuck = list[deepest]!.region ?? [...new Set(list.flatMap((u) => u.region ?? []))].sort((a, b) => list.filter((u) => u.region === b).length - list.filter((u) => u.region === a).length)[0];
    if (!stuck) return list.map((u) => ({ ...u.tag, at: u.spots[0]! })); // 連外島都擠在一起，實際的縮放範圍不會發生
    merged.add(stuck);
  }
}
const extent = (s: [number, number][]) => Math.max(...s.map((p) => p[0])) - Math.min(...s.map((p) => p[0]));
