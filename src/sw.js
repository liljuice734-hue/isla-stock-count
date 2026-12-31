// Saves the app on the device so it opens and works without internet. Counts are kept separately, in the browser database.
const CACHE = "isla-stock-count-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("isla-stock-count-") && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (event) => { if (event.data === "update") self.skipWaiting(); });
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const isApp = event.request.mode === "navigate" && !url.pathname.endsWith(".txt");
    const saved = await cache.match(isApp ? "./" : event.request, { ignoreSearch: true });
    return saved ?? fetch(event.request);
  })());
});
