// 警廣即時路況裡雙北桃園的坍方、落石和道路中斷。施工和事先排定的管制要人工審核，不走這裡。
import inside from "@turf/boolean-point-in-polygon";
import type { MultiPolygon } from "geojson";
import { z } from "zod";
import coverage from "./coverage.json" with { type: "json" };
import { shared } from "./live.ts";
import { RADIO, type LiveItem } from "./live-types.ts";
import { agency, ELSEWHERE, FAST, roadName, scrub } from "./pbs-text.ts";
import { ms, toIso } from "./time.ts";

const row = z.object({ UID: z.string().regex(/^[\w-]{3,40}$/), srcdetail: z.string(), roadtype: z.string(), areaNm: z.string(), road: z.string(), comment: z.string(), happendate: z.string(), happentime: z.string(), modDttm: z.string(), x1: z.string(), y1: z.string(), direction: z.string() });
const KINDS = [[/坍|崩塌|崩落|土石|滑落/, "坍方或土石"], [/落石/, "落石"], [/塌陷|掏空|路基/, "路面或路基受損"], [/淹水|積水/, "淹水"], [/(樹|林木|樹木|電線桿|電桿)[^。；.]{0,6}(倒|斷)|倒塌/, "路樹或物體倒塌"]] as const;
const SLIDE = /坍方|坍塌|崩塌|崩落|土石|落石|塌陷|掏空/, SHUT = /封閉|封路|無法通行|不通|阻斷|中斷|禁止通行|不得通行/;
const OVER = /已排除|[:：\s]排除|[(（]排除|排除\s*\*|解除|恢復(通行|正常|暢通|雙向)|搶通|未發現|未見|不影響通行/g, NOT_YET = /預[計定]|俟|待|不|尚|未|將|才|後再|搶修中/;
/** 還沒發生的提醒不算，例如「如遇降雨將封閉」 */
const FORECAST = /遇|不排除|機率|機動|可能|預防|避免|預警|慎防|注意落石/;
const HERE = /[臺台]北市|北市|新北|桃園|中正[一二]?|大同|中山|松山|大安|萬華|信義|士林|北投|內湖|南港|文山|板橋|三重|中和|永和|新莊|新店|樹林|鶯歌|三峽|淡水|汐止|瑞芳|土城|蘆洲|五股|泰山|林口|深坑|石碇|坪林|三芝|石門|八里|平溪|雙溪|貢寮|金山|萬里|烏來|中壢|大溪|楊梅|蘆竹|大園|龜山|八德|龍潭|平鎮|新屋|觀音|復興/;

/** 通報已經註明處理完。「預計 18 時恢復通行」不算 */
export const isOver = (t: string) => [...t.matchAll(OVER)].some((m) => !NOT_YET.test((t.slice(0, m.index).split(/[，,。；;*]/).at(-1) ?? "").slice(-14)));
/** 最新一則通報太舊或格式看不懂就丟出錯誤，不能當成沒有坍方 */
export function readRadio(raw: unknown, now: number, /** 連已排除的也要，記錄用 */ past = false): { dataAt: string; items: LiveItem[] } {
  const rows = z.object({ result: z.array(row).min(1) }).parse(raw).result, at = (s: string) => ms(`${s.slice(0, 10)}T${s.slice(11, 19)}+08:00`), newest = Math.max(...rows.map((r) => at(r.modDttm)).filter((t) => t <= now + 10 * 60_000));
  if (!Number.isFinite(newest) || now - newest > RADIO.staleMs) throw new Error("資料過舊");
  // 同一件事每次更新會換尾碼，只看最新的
  const latest = new Map<string, z.infer<typeof row>>(), no = (r: { UID: string }) => +(/-(\d+)$/.exec(r.UID)?.[1] ?? 0);
  for (const r of rows) { const k = r.UID.replace(/-\d+$/, ""), old = latest.get(k); if (!old || no(r) > no(old)) latest.set(k, r); }
  const items = [...latest].flatMap(([k, r]): LiveItem[] => {
    if (/施工|事故|阻塞|號誌/.test(r.roadtype)) return []; const body = scrub(r.comment.replace(/<[^>]*>/g, " ")).normalize("NFKC").replace(/\s+/g, " ").trim(), from = agency(r.srcdetail.replace(/熱心聽眾[\d\s]*\+?/g, "")).slice(0, 30);
    if (!from) return []; // 只有民眾回報、沒有機關確認
    const now_ = body.split(/[。；;]|\.(?!\d)/).filter((x) => !FORECAST.test(x)).join("。"), slide = SLIDE.test(now_), shut = SHUT.test(now_), kind = KINDS.find(([re]) => re.test(now_))?.[1];
    if (!kind || (!slide && !shut) || (isOver(body) && !past) || FAST.test(r.areaNm.normalize("NFKC")) || FAST.test(body.slice(0, 40))) return [];
    // 有寫公里數的座標才是真的位置，其他是系統的預設值
    const p: [number, number] = [+r.x1, +r.y1], real = /在\s*[\d.]+\s*公里/.test(body) && p.every(Number.isFinite), area = r.areaNm.replace(/^\(.*?\)-?/, ""), words = `${area} ${from} ${body}`;
    if (real ? !inside(p, coverage as MultiPolygon) : ELSEWHERE.test(words.replaceAll("台", "臺")) || !HERE.test(words)) return [];
    const found = roadName({ ...r, comment: body }), name = /封路|目前|道路$|無法/.test(found) ? "" : found, start = at(`${r.happendate} ${r.happentime}`), updated = at(r.modDttm); if (Number.isNaN(start) || Number.isNaN(updated)) throw new Error("時間格式改了"); if (start > now + 10 * 60_000) return [];
    return [{ id: `pbs-${k.toLowerCase()}`, title: `${name || area || "道路"} ${kind}`.slice(0, 60), area: (/市-/.test(area) ? area.replace("-", " ") : from).slice(0, 40), reason: body.slice(0, 300), kind: shut ? "道路不通" : "沒有寫明是否封閉", start: toIso(start), end: isOver(body) ? toIso(updated) : null, updatedAt: toIso(updated), point: real ? p : null }];
  });
  return { dataAt: toIso(newest), items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) };
}
export const radioSource = (get: (url: string) => Promise<string>, clock: () => number = Date.now) => shared(async () => { try { return { state: "ok", ...readRadio(JSON.parse(await get(RADIO.feed)), clock()) }; } catch { return { state: "unavailable" }; } }, clock);
