"use client";
import { useState } from "react";
import { useNow } from "../lib/client.ts";
import { NO_STATS, saved } from "../lib/saved.ts";
/** 停用統計，只記在這個瀏覽器 */
export function StatsSwitch() {
  const ready = useNow() !== null, [n, setN] = useState(0), off = ready && n >= 0 && !!saved.get(NO_STATS);
  return <p><button type="button" className="chip" aria-pressed={off} disabled={!ready} onClick={() => { saved.set(NO_STATS, off ? "" : "1"); setN(n + 1); }}>不要統計我的瀏覽</button>　<span role="status">{off ? "已停用，這個瀏覽器不會再送出統計。" : ""}</span></p>;
}
