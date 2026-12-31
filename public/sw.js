// 只存網站外殼和看過的封路、活動資料。頁面和資料都先連網路，連不上才用存下的，所以不會卡在舊版。
// 即時狀況（/api）一律不存：離線時要顯示「無法取得」，不能拿舊的充數。
const SHELL = "shell-v1", DATA = "data-v1", KEEP = [SHELL, DATA], MAX = { [SHELL]: 120, [DATA]: 80 };
const PAGES = ["/", "/check", "/events", "/about"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => Promise.allSettled(PAGES.map((p) => c.add(p))))); });
self.addEventListener("activate", (e) => { e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((ks) => Promise.all(ks.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))])); });
async function save(name, key, res) {
  const c = await caches.open(name); await c.delete(key); await c.put(key, res);
  const keys = await c.keys(); await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX[name])).filter((k) => !PAGES.includes(new URL(k.url).pathname)).map((k) => c.delete(k)));
}
/** key 不含問號後面的內容，使用者選的日期和活動不會留在快取裡 */
async function networkFirst(e, name, key, fallback) {
  try { const r = await fetch(e.request); if (r.ok && !r.redirected) e.waitUntil(save(name, key, r.clone())); return r; }
  catch (err) { const hit = (await caches.match(key)) ?? (fallback && (await caches.match(fallback))); if (hit) return hit; throw err; }
}
async function cacheFirst(e, key) { const hit = await caches.match(key); if (hit) return hit; const r = await fetch(e.request); if (r.ok) e.waitUntil(save(SHELL, key, r.clone())); return r; }
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.searchParams.has("_rsc")) return;
  if (e.request.mode === "navigate") e.respondWith(networkFirst(e, SHELL, u.pathname, "/"));
  else if (u.pathname.startsWith("/data/")) e.respondWith(networkFirst(e, DATA, u.pathname));
  else if (/^\/(_next\/static|maplibre|icons)\//.test(u.pathname)) e.respondWith(cacheFirst(e, u.pathname));
  else if (/^\/(places\/|sample-route)/.test(u.pathname)) e.respondWith(networkFirst(e, DATA, u.pathname));
});
