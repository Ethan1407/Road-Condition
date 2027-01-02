"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useNow } from "../lib/client.ts";
import { DATA_BASE } from "../lib/data-base.ts";
import { activeOn } from "../lib/closures.ts";
import type { Closure, SportsEvent } from "../lib/schema.ts";
import { today as todayOf } from "../lib/time.ts";
import { Actions, RegText } from "./EventBits.tsx";
import { StatusLine } from "./ClosureItem.tsx";
import { ShareButton } from "./ShareButton.tsx";

const ClosureMap = dynamic(() => import("./ClosureMap.tsx").then((m) => m.ClosureMap), { ssr: false, loading: () => <div className="map" /> });
/** 報名狀態要看現在時間，不能在建置時決定 */
export function EventActions({ event }: { event: SportsEvent }) {
  const now = useNow();
  if (now === null) return <p className="muted">載入報名狀態</p>;
  const today = todayOf(now);
  return <><p><strong><RegText event={event} now={now} today={today} /></strong></p><div className="chips"><Actions event={event} now={now} today={today} /><a className="button second" href={`${DATA_BASE}/ics/${event.id}.ics`} download>加入行事曆（.ics）</a><ShareButton title={event.name} path={`/events/${event.id}`} /></div></>;
}
export function EventMap({ closures, day }: { closures: Closure[]; day: string }) {
  const items = useMemo(() => activeOn(closures, day), [closures, day]);
  return <><ul className="plain">{items.map((i) => <li key={i.closure.id}><StatusLine item={i} /></li>)}</ul><div className="mini-map"><ClosureMap items={items} fitAll embedded label="這場活動的封路" /></div></>;
}
