// 底圖樣式。6 秒內載不到就改用內建的簡易底圖：只有縣市界線和名稱，不需要連到別的網站。
import type { StyleSpecification } from "maplibre-gl";
import { BASE_WAIT_MS, BASEMAP_STYLE } from "./config.ts";
import type { Theme } from "./theme.ts";

/** ok 是正常底圖；plain 是簡易底圖，或圖磚中途斷線 */
export type BaseState = "ok" | "plain";
export type Base = { theme: Theme; state: BaseState; style: StyleSpecification };
/** 拿掉字型網址，文字一律用裝置的字型畫：對方的字型壞掉時路名標籤才不會消失，也少下載幾個檔 */
export function ownFonts(s: StyleSpecification): StyleSpecification { const own = { ...s }; delete own.glyphs; return own; }
export async function basemap(theme: Theme, plain = false): Promise<Base> {
  if (!plain) try {
    const r = await fetch(BASEMAP_STYLE[theme], { signal: AbortSignal.timeout(BASE_WAIT_MS), credentials: "omit" }); if (!r.ok) throw new Error(String(r.status)); const s = (await r.json()) as StyleSpecification; if (!Array.isArray(s.layers) || !s.sources) throw new Error("格式不對");
    return { theme, state: "ok", style: ownFonts(s) };
  } catch { /* 改用簡易底圖 */ }
  return { theme, state: "plain", style: (await import("./plain-map.ts")).plainStyle(theme) };
}
