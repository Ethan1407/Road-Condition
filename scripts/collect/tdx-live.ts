// TDX 即時道路事件 → 和警廣轉送檔同一種格式。只在警廣完全無法取得時使用。
import { z } from "zod";
import { countyAt } from "../../src/lib/county-at.ts";
import { countyIn } from "../../src/lib/live.ts";
import { FAST, scrub } from "../../src/lib/pbs-text.ts";
import { feedSchema, type Feed } from "../../src/lib/radio-feed.ts";
import { toIso } from "../../src/lib/time.ts";
import { wktLines, type TdxEvent } from "./tdx.ts";

type LiveEvent = Omit<TdxEvent, "Impact"> & { EventSubType?: number; LastUpdateTime?: string | null; Impact?: { Severity?: number; Regulations?: number[] | null; Duration?: { DurationStartTime?: string | null; DurationEndTime?: string | null } | null } | null };
const KINDS: Record<number, string> = { 402: "預警性封閉", 603: "落石", 604: "坍方", 605: "淹水", 606: "山崩", 607: "土石流", 802: "路面損毀" }, SLIDE = new Set([603, 604, 606, 607]);
const outer = z.object({ UpdateTime: z.string(), SrcUpdateTime: z.string().nullish(), Items: z.array(z.unknown()) }), time = (s: string | null | undefined) => { const t = Date.parse(!s ? "" : /(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(" ", "T")}+08:00`); return Number.isFinite(t) ? t : null; };
/** 只收坍方、落石，以及寫明全線封閉的災害或預警性封閉。事故、施工、壅塞不收 */
export function tdxLive(raw: unknown, now: number): Feed {
  const w = outer.parse(raw), dataAt = time(w.SrcUpdateTime) ?? time(w.UpdateTime); if (dataAt === null) throw new Error("TDX 沒有寫資料時間");
  const items = (w.Items as LiveEvent[]).flatMap((e): Feed["items"] => {
    const kind = KINDS[e.EventSubType ?? 0], shut = e.Impact?.Severity === 2 || !!e.Impact?.Regulations?.includes(1), road = e.Location?.FreeExpressHighway; if (!e.EventID || !kind || (!shut && !SLIDE.has(e.EventSubType!)) || !road?.Road || FAST.test(road.Road)) return [];
    const start = time(e.EffectiveTime) ?? time(e.Impact?.Duration?.DurationStartTime) ?? time(e.PublishTime), end = time(e.ExpireTime) ?? time(e.Impact?.Duration?.DurationEndTime); if (start === null || start > now + 600_000 || (end !== null && end <= now)) return [];
    const p = wktLines(e.Positions)[0]?.[0] ?? wktLines(e.Geometry)[0]?.[0] ?? null, county = (p && countyAt(p, 300)) ?? countyIn(e.Description ?? ""), name = scrub(road.Road).replace(/[<>]/g, "").slice(0, 30), km = [road.StartKM, road.EndKM].filter((x, i, a) => x && /^[\dKk+.]{1,12}$/.test(x) && a.indexOf(x) === i).join(" 至 ");
    return [{ id: `tdx-${e.EventID.replace(/[^\w-]/g, "").slice(0, 60)}`, title: `${name} ${kind}`, area: name, reason: `${km ? `${km}，` : ""}${kind}${shut ? "，道路不通" : ""}`, kind: shut ? "道路不通" : "沒有寫明是否封閉", start: toIso(start), end: end === null ? null : toIso(end), updatedAt: toIso(time(e.LastUpdateTime) ?? time(e.PublishTime) ?? start), point: p, county }];
  });
  return feedSchema.parse({ v: 1, fetchedAt: toIso(now), dataAt: toIso(dataAt), items });
}
