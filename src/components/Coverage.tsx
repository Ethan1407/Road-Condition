"use client";
// 各縣市的涵蓋等級。先用建置時的抓取紀錄，讀到最新的 /api/status 後換掉。
import { createContext, useContext, useEffect, useState } from "react";
import { CATEGORY } from "../lib/closures.ts";
import { loadStatus } from "../lib/client.ts";
import { COUNTIES, countyCode, REGION_NAMES, REGION_TEXT, REGIONS, type CountyCode } from "../lib/counties.ts";
import { isCut, lastReached, LEVEL_NAME, levelOf, levelText, LOCAL_SOURCES, sourcesFor } from "../lib/coverage-levels.ts";
import { CLOSURE_STATUS } from "../lib/events.ts";
import { NO_REACH, type Reach } from "../lib/reach.ts";
import type { SportsEvent } from "../lib/schema.ts";
import { isoDate, shortDate } from "../lib/time.ts";

const Context = createContext<Reach>(NO_REACH);
export const useReach = () => useContext(Context);
export function ReachProvider({ built, children }: { built: Reach; children: React.ReactNode }) {
  const [now, set] = useState<Reach | null>(null);
  useEffect(() => { let on = true; void loadStatus().then((c) => { if (on && c?.reach) set(c.reach); }); return () => { on = false; }; }, []);
  return <Context value={now ?? built}>{children}</Context>;
}
/** 還沒公布時，順便說明那個縣市的資料收集到什麼程度 */
export function ClosureText({ e }: { e: SportsEvent }) {
  const reach = useReach(), c = e.venue.city && countyCode(e.venue.city);
  return <>{CLOSURE_STATUS[e.closureStatus]}{e.closureStatus === "not_announced" && c && levelOf(c, reach) !== "full" && `（${e.venue.city}${levelText(c, reach)}）`}</>;
}
const KINDS = Object.keys(CATEGORY) as (keyof typeof CATEGORY)[];
export function CoverageTable({ counts }: { /** 今天和之後的封路筆數 */ counts: Record<CountyCode, number> }) {
  const reach = useReach(), last = (c: CountyCode) => { const t = lastReached(c, reach); return t ? `${shortDate(isoDate(t))} ${t.slice(11, 16)}` : LOCAL_SOURCES[c] ? "沒有成功過" : "沒有"; };
  return <div className="table-wrap" role="region" aria-label="各縣市的封路資料" tabIndex={0}><table className="levels"><thead><tr><th scope="col">縣市</th><th scope="col">收錄情況</th><th scope="col">封路</th><th scope="col">最後成功檢查</th><th scope="col">讀哪些機關（種類）</th></tr></thead><tbody>{REGION_NAMES.flatMap((r) => REGIONS[r].map((c) => <tr key={c}><th scope="row">{COUNTIES[c]}<small className="muted">　{REGION_TEXT[r]}</small></th><td>{LEVEL_NAME[levelOf(c, reach)]}</td><td>{counts[c]} 筆</td><td>{last(c)}</td><td className="wrap">{isCut(c, reach) && "地方公告目前抓不到。"}{LOCAL_SOURCES[c] ? KINDS.flatMap((k) => { const s = sourcesFor(c, k); return s.length ? [`${CATEGORY[k]}：${s.join("、")}`] : []; }).join("；") : "沒有"}</td></tr>))}</tbody></table></div>;
}
