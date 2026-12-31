"use client";
// 深色模式。選擇存在瀏覽器；真正套用的是 <html data-theme>，由 layout 的小段程式在畫面出現前就設好，才不會閃白。
import { useSyncExternalStore } from "react";
import { THEME_KEY } from "./theme-script.ts";
export type Theme = "light" | "dark";
export type Choice = "system" | Theme;
const watch = (cb: () => void) => { window.addEventListener("themechange", cb); return () => window.removeEventListener("themechange", cb); };
export const currentTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export const useTheme = (): Theme => useSyncExternalStore(watch, currentTheme, () => "light");
const choice = (): Choice => { try { const c = localStorage.getItem(THEME_KEY); return c === "dark" || c === "light" ? c : "system"; } catch { return "system"; } };
export const useChoice = (): Choice => useSyncExternalStore(watch, choice, () => "system");
export function choose(c: Choice) { try { if (c === "system") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, c); } catch { /* 無痕模式可能禁止儲存 */ } window.dispatchEvent(new Event("themechoice")); }
