"use client";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { Checked } from "./checked.ts";
import type { DataIndex, EventRoads, EventSites } from "./dataset.ts";
import { freshLive, LIVE, RADIO, type LiveAll } from "./live-types.ts";
import { indexPlaces, type PlaceFile, type PlaceIndex } from "./places.ts";
import type { Closure, SportsEvent } from "./schema.ts";

/** 練習模式改讀另一份資料，見 scripts/practice.ts */
export const DATA_BASE = process.env.NEXT_PUBLIC_DATA_BASE ?? "/data";
const cache = new Map<string, Promise<unknown>>();
function get<T>(file: string): Promise<T> {
  let p = cache.get(file) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${DATA_BASE}/${file}`).then((r) => { if (!r.ok) throw new Error(`${file} ${r.status}`); return r.json() as Promise<T>; });
    p.catch(() => cache.delete(file)); // 失敗的不快取，重試才有用
    cache.set(file, p);
  }
  return p;
}
export const loadIndex = () => get<DataIndex>("index.json");
/** 只載入所選月份，加上沒有結束日或橫跨很久的封路 */
export async function loadClosures(month: string): Promise<Closure[]> {
  const always = get<Closure[]>("closures/open.json"), index = await loadIndex(); // 兩個檔案同時抓
  const [m, open] = await Promise.all([index.closureMonths.includes(month) ? get<Closure[]>(`closures/${month}.json`) : [], always]);
  return [...m, ...open];
}
export async function loadClosuresBetween(from: string, to: string): Promise<Closure[]> {
  const months = (await loadIndex()).closureMonths.filter((m) => m >= from && m <= to), all = (await Promise.all([from, ...months].map(loadClosures))).flat();
  return [...new Map(all.map((c) => [c.id, c])).values()]; // 跨月的封路每個月都有一份
}
export async function loadEvents(pick: (month: string) => boolean): Promise<SportsEvent[]> {
  const index = await loadIndex();
  return (await Promise.all(index.eventMonths.filter(pick).map((m) => get<SportsEvent[]>(`events/${m}.json`)))).flat();
}

/** 地名索引約 280 KB（壓縮後），點了搜尋框才下載 */
let places: Promise<PlaceIndex> | null = null;
export const loadPlaces = () => (places ??= fetch("/places.json").then(async (r) => { if (!r.ok) throw new Error(`places ${r.status}`); return indexPlaces((await r.json()) as PlaceFile); }).catch((e: unknown) => { places = null; throw e; }));
export const loadEventSites = () => get<EventSites>("event-sites.json");
export const loadEventRoads = () => get<EventRoads>("event-roads.json");

export type Loaded<T> = { state: "loading" } | { state: "error"; retry: () => void } | { state: "ready"; data: T };
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [r, set] = useState<{ key: string; data?: T; failed?: boolean }>({ key: "" }), [n, setN] = useState(0);
  const full = `${key}#${n}`;
  useEffect(() => {
    let live = true;
    load().then((data) => live && set({ key: full, data }), () => live && set({ key: full, failed: true }));
    return () => { live = false; };
    // load 由 key 決定，刻意不放進相依
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  if (r.key !== full) return { state: "loading" };
  return r.failed ? { state: "error", retry } : { state: "ready", data: r.data as T };
}

/** 看「今天」時才向伺服器要即時資料，之後每 5 分鐘更新；更新期間保留上一次的結果。null 代表還沒有結果 */
export function useLive(on: boolean, now: number): LiveAll | null {
  const [live, set] = useState<LiveAll | null>(null);
  useEffect(() => {
    if (!on) return; let stop = false;
    const load = () => void fetch("/api/live").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<LiveAll>; }).then((l) => { if (!stop) set(l); }, () => { if (!stop) set((old) => old ?? { roads: { state: "unavailable" }, radio: { state: "unavailable" } }); });
    load(); const t = setInterval(load, LIVE.keepMs); return () => { stop = true; clearInterval(t); };
  }, [on]);
  return on && live ? { roads: freshLive(live.roads, now), radio: freshLive(live.radio, now, RADIO.staleMs) } : null;
}

/** 上次成功檢查機關公告的時間。讀不到就是 null，畫面不寫 */
export function useChecked(): string | null {
  const [at, set] = useState<string | null>(null);
  useEffect(() => { let live = true; fetch("/api/status").then((r) => (r.ok ? r.json() : null)).then((c: Checked | null) => { if (live && c?.at) set(c.at); }, () => { /* 讀不到就不寫 */ }); return () => { live = false; }; }, []);
  return at;
}

const minute = () => Math.floor(Date.now() / 60_000) * 60_000;
const tick = (cb: () => void) => { const t = setInterval(cb, 30_000); document.addEventListener("visibilitychange", cb); return () => { clearInterval(t); document.removeEventListener("visibilitychange", cb); }; };
/** 現在時間（每分鐘更新）；預先產生的 HTML 裡是 null，避免把建置時的「今天」寫死 */
export const useNow = () => useSyncExternalStore<number | null>(tick, minute, () => null);

/** 篩選條件寫進網址，不新增瀏覽紀錄 */
export function useUrl() {
  const params = useSearchParams(), path = usePathname();
  const set = useCallback((patch: Record<string, string | null | undefined>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k);
    const q = p.toString(); window.history.replaceState(null, "", q ? `${path}?${q}` : path);
  }, [path]);
  return useMemo(() => ({ params, set }), [params, set]);
}
