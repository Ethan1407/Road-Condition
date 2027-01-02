/** 記在瀏覽器裡的小設定。無痕模式可能禁止儲存，失敗就當作沒有 */
export const saved = {
  get: (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* 不影響使用 */ } },
};
/** 使用者選擇不要統計。Umami 的程式也認得這個名稱 */
export const NO_STATS = "umami.disabled";
