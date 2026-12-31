"use client";
import { choose, useChoice, type Choice } from "../lib/theme.ts";
/** 外觀：跟隨系統、淺色、深色。選擇記在瀏覽器裡 */
export function ThemePicker() {
  const c = useChoice();
  return <label className="theme"><span>外觀</span><select value={c} onChange={(e) => choose(e.target.value as Choice)}><option value="system">跟隨系統</option><option value="light">淺色</option><option value="dark">深色</option></select></label>;
}
