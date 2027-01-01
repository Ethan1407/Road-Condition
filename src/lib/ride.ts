// 「能不能騎」的顏色、文字和符號。地圖、清單、圖例、路線檢查都從這裡拿，不要在別處另外寫顏色。
import type { ActiveClosure, ActiveSegment, Access } from "./closures.ts";
import { verdict } from "./closures.ts";
import type { Closure } from "./schema.ts";

/** closed 不能騎；caution 部分不能騎或只能牽行；unknown 公告沒寫、還沒公告；open 可以騎 */
export type Ride = "closed" | "caution" | "unknown" | "open";
/** 由嚴重到輕微 */
export const RIDES: Ride[] = ["closed", "caution", "unknown", "open"];
/** sign 路牌底色、symbol 路牌符號、edge 路牌外緣、line 線、ink 白底上的文字和符號 */
type Tone = { sign: string; symbol: string; edge: string; line: string; ink: string };
export const RIDE: Record<Ride, { text: string; light: Tone; dark: Tone }> = {
  closed: { text: "不能騎", light: { sign: "#C62F2F", symbol: "#FFFFFF", edge: "#FFFFFF", line: "#C62F2F", ink: "#B92A2A" }, dark: { sign: "#F0554B", symbol: "#FFFFFF", edge: "#12191E", line: "#FF6B61", ink: "#FF8278" } },
  caution: { text: "部分不能騎或只能牽行", light: { sign: "#F2B134", symbol: "#3A2A00", edge: "#7A5400", line: "#B87A00", ink: "#855700" }, dark: { sign: "#FFC857", symbol: "#3A2A00", edge: "#12191E", line: "#FFC857", ink: "#FFC857" } },
  unknown: { text: "公告沒寫或還沒公告", light: { sign: "#4F6377", symbol: "#FFFFFF", edge: "#FFFFFF", line: "#4F6377", ink: "#4F6377" }, dark: { sign: "#A9BACB", symbol: "#12191E", edge: "#12191E", line: "#A9BACB", ink: "#A9BACB" } },
  open: { text: "可以騎", light: { sign: "#0F6E6E", symbol: "#FFFFFF", edge: "#FFFFFF", line: "#0F6E6E", ink: "#0F6E6E" }, dark: { sign: "#5CC4BE", symbol: "#12191E", edge: "#12191E", line: "#5CC4BE", ink: "#5CC4BE" } },
};
/** 路牌外形，尖角在 (0, 1)。可以騎的不放路牌，只用小圓點 */
export const SIGN = {
  body: "M-11-30h22a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-22a4 4 0 0 1-4-4v-18a4 4 0 0 1 4-4z",
  whole: "M-11-30h22a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-7l-4 5-4-5h-7a4 4 0 0 1-4-4v-18a4 4 0 0 1 4-4z",
  /** 都是實心圖形：橫槓、驚嘆號、問號 */
  symbol: {
    closed: "M-7-19.5h14a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z",
    caution: "M-2-26h4l-.6 10.5h-2.8zM-1.9-13.3h3.8v3.8h-3.8z",
    unknown: "M-5.6-21.2c0-3.2 2.4-5.3 5.7-5.3 3.4 0 5.7 1.9 5.7 4.8 0 2.1-1.1 3.3-2.6 4.3-1.3.9-1.7 1.3-1.7 2.4h-3.3c0-2.4.9-3.5 2.6-4.6 1.1-.7 1.6-1.2 1.6-2.1 0-1.1-.9-1.8-2.3-1.8-1.5 0-2.4.9-2.5 2.3zM-2-13.3h3.8v3.8h-3.8z",
    open: "M-7-17l3-3 2.8 2.8 5.2-5.7 3 2.8-8.1 8.8z",
  },
} as const satisfies { body: string; whole: string; symbol: Record<Ride, string> };

const OF: Record<Access, Ride> = { closed: "closed", walk: "caution", unknown: "unknown", open: "open" };
/** 單一路段，決定線的顏色 */
export const rideOfSegment = (s: Pick<ActiveSegment, "bicycleAccess">): Ride => OF[s.bicycleAccess];
/** 整筆的結論，決定路牌和清單標籤的顏色。只有一部分不能騎時是黃色 */
export const rideOf = (a: ActiveClosure): Ride => { const v = verdict(a); return v.part && v.kind !== "unknown" ? "caution" : OF[v.kind]; };
export const worst = (list: Ride[]): Ride => RIDES.find((r) => list.includes(r)) ?? "unknown";

/** sure 已公告（實線、實心路牌）；guess 推測；unchecked 未確認。後兩種都是虛線、白底路牌 */
export type Certainty = "sure" | "guess" | "unchecked";
export const certaintyOf = (c: Pick<Closure, "verification" | "status">): Certainty => (c.verification === "unverified" ? "unchecked" : c.status === "estimated" ? "guess" : "sure");

/** 網頁用的 CSS 變數，由 layout 放進 <head> */
export const rideCss = (): string => {
  const vars = (t: "light" | "dark") => RIDES.map((r) => `--${r}:${RIDE[r][t].line};--${r}-sign:${RIDE[r][t].sign};--${r}-symbol:${RIDE[r][t].symbol};--${r}-ink:${RIDE[r][t].ink}`).join(";");
  return `:root{${vars("light")}}:root[data-theme=dark]:not(:has(.review)){${vars("dark")}}`;
};
