// Keeps a copy of the app so it still opens offline.
// Network first: a new version is used on the very next load, and the saved copy is only for offline starts.
// Firebase (sign-in, data and its scripts) is cross-origin and never passes through here.
const CACHE = "jotepap-v40";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(r, { cache: "no-cache" });   // revalidate with the server, so a deploy shows at once
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(r, { ignoreSearch: r.mode === "navigate" });
      if (hit) return hit;
      throw err;
    }
  })());
});
