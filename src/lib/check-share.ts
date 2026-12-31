// 路線檢查的分享文字。只有日期、時間、路段名稱和資料時間：不能有座標、檔名、起點、終點或 GPX。
import type { Group } from "./check.ts";
import type { Closure } from "./schema.ts";
import { longDate, toIso, windowText } from "./time.ts";
export function shareText(o: { date: string; time: string; groups: Group[]; closures: Closure[]; updatedAt: string | null }): string {
  const by = new Map(o.closures.map((c) => [c.id, c])), WORD = { hit: "會遇到", confirm: "請確認" } as const, clock = (t: number) => toIso(t).slice(11, 16);
  const rows = o.groups.flatMap((g) => { const c = by.get(g.closureId); if (!c || g.result === "clear") return []; const w = g.items[0]!.windows[0]; return [`・${WORD[g.result]}：${c.title}，約 ${clock(g.passFrom)} 經過${w ? `（封閉 ${windowText(w, o.date)}）` : ""}`]; });
  return [`${longDate(o.date)} ${o.time} 出發`, ...(rows.length ? rows : ["依預估時間，沒有查到會遇到的封路（不代表沒有封路）"]), ...(o.updatedAt ? [`封路資料更新：${longDate(o.updatedAt.slice(0, 10))}`] : [])].join("\n");
}
