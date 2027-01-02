"use client";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { Checked } from "./checked.ts";
import { inMonths } from "./closures.ts";
import { REGION_NAMES, regionOf, type Region } from "./counties.ts";
import { DATA_BASE } from "./data-base.ts";
import type { DataIndex, EventRoads, EventSites } from "./dataset.ts";
import { takeEarly } from "./early.ts";
import { freshLive, freshRadio, LIVE, type LiveAll } from "./live-types.ts";
import { indexPlaces, type PlaceFile, type PlaceIndex } from "./places.ts";
import type { Closure, SportsEvent } from "./schema.ts";

const cache = new Map<string, Promise<unknown>>();
function get<T>(file: string): Promise<T> {
  let p = cache.get(file) as Promise<T> | undefined;
  if (!p) {
    p = (takeEarly(file) ?? fetch(`${DATA_BASE}/${file}`)).then((r) => { if (!r.ok) throw new Error(`${file} ${r.status}`); return r.json() as Promise<T>; });
    p.catch(() => cache.delete(file)); // 失敗的不快取，重試才有用
    cache.set(file, p);
  }
  return p;
}
export const loadIndex = () => get<DataIndex>("index.json");
/** 只載入所選區域和月份，加上沒有結束日或橫跨很久的封路 */
export async function loadClosures(from: string, to = from, regions: readonly Region[] = REGION_NAMES): Promise<Closure[]> {
  const index = await loadIndex();
  if (from >= index.soonFrom) try { const want = new Set<string>(regions); return (await get<Closure[]>("closures/soon.json")).filter((c) => c.city.some((x) => want.has(regionOf(x))) && inMonths(c, from, to)); } catch { /* 改抓月份檔 */ }
  const files = regions.flatMap((r) => { const f = index.regions[r]; return f ? [...f.months.filter((m) => m >= from && m <= to), ...(f.open ? ["open"] : [])].map((m) => `closures/${r}/${m}.json`) : []; });
  const all = (await Promise.all(files.map((f) => get<Closure[]>(f)))).flat();
  return [...new Map(all.map((c) => [c.id, c])).values()]; // 跨月、跨區的封路每個檔案都有一份
}
export async function loadEvents(pick: (month: string) => boolean): Promise<SportsEvent[]> {
  const index = await loadIndex();
  return (await Promise.all(index.eventMonths.filter(pick).map((m) => get<SportsEvent[]>(`events/${m}.json`)))).flat();
}

/** 地名索引分成全台常用（top）和各區全部，點了搜尋框、需要時才下載 */
const places = new Map<Region | "top", Promise<PlaceIndex>>();
export function loadPlaces(part: Region | "top"): Promise<PlaceIndex> {
  let p = places.get(part);
  if (!p) { p = fetch(`/places/${part}.json`).then(async (r) => { if (!r.ok) throw new Error(`places ${r.status}`); return indexPlaces((await r.json()) as PlaceFile); }); p.catch(() => places.delete(part)); places.set(part, p); }
  return p;
}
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

const NO_LIVE: LiveAll = { roads: { state: "unavailable" }, radio: { state: "unavailable" } };
/** 看「今天」時才向伺服器要即時資料，之後每 5 分鐘更新；更新期間保留上一次的結果。null 代表還沒有結果 */
export function useLive(on: boolean, now: number): LiveAll | null {
  const [live, set] = useState<LiveAll | null>(null);
  useEffect(() => {
    if (!on) return; let stop = false;
    const load = () => { if (!navigator.onLine) return set(NO_LIVE); /* 瀏覽器可能還留著一分鐘內的回應 */ void fetch("/api/live").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<LiveAll>; }).then((l) => { if (!stop) set(l); }, () => { if (!stop) set((old) => (navigator.onLine && old ? old : NO_LIVE)); }); };
    // 離線時一律寫無法取得，不留著舊的通報
    const lost = () => set(NO_LIVE); window.addEventListener("offline", lost); window.addEventListener("online", load);
    load(); const t = setInterval(load, LIVE.keepMs); return () => { stop = true; clearInterval(t); window.removeEventListener("offline", lost); window.removeEventListener("online", load); };
  }, [on]);
  return on && live ? { roads: freshLive(live.roads, now), radio: freshRadio(live.radio, now) } : null;
}

let status: Promise<Checked | null> | undefined;
/** 同一頁只讀一次；失敗的不留著 */
export const loadStatus = () => (status ??= fetch("/api/status").then((r) => (r.ok ? (r.json() as Promise<Checked>) : null)).catch(() => null).then((c) => { if (!c) status = undefined; return c; }));
/** 上次成功檢查機關公告的時間。讀不到就是 null，畫面不寫 */
export function useChecked(): string | null {
  const [at, set] = useState<string | null>(null);
  useEffect(() => { let live = true; void loadStatus().then((c) => { if (live && c?.at) set(c.at); }); return () => { live = false; }; }, []);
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
