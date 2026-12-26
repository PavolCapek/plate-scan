const release = "2.11.0";
const cache = "plate-scan-release-" + release;
const assets = [
  "./",
  "./index.html",
  "./app.css",
  "./app.mjs",
  "./results.mjs",
  "./shortcut.mjs",
  "./corrections.mjs",
  "./nutrition.mjs",
  "./diary.mjs",
  "./backup.mjs",
  "./backup-ui.mjs",
  "./cloud.mjs",
  "./targets.mjs",
  "./progress.mjs",
  "./updates.mjs",
  "./icon.svg",
  "./bowl.svg",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
  "./prompt.txt",
];
const urls = new Set(
  assets.map((path) => new URL(path, self.registration.scope).href),
);

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      // Fill a separate cache in one operation. Leave the working version intact on failure.
      const next = await caches.open(cache);
      await next.addAll(
        [...urls].map((url) => new Request(url, { cache: "reload" })),
      );
      // The prototype has no update button. Activate its successor for the next navigation.
      if (await caches.has("plate-scan-v2")) await self.skipWaiting();
    })(),
  ),
);

self.addEventListener("message", (event) => {
  if (event.data === "INSTALL") event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      let upgraded = false;
      for (const name of await caches.keys()) {
        if (
          name !== cache &&
          (name === "plate-scan-v2" || name.startsWith("plate-scan-release-"))
        ) {
          upgraded = true;
          await caches.delete(name);
        }
      }
      if (upgraded) {
        // The new page consumes this once, even if iOS restarts the app.
        // A missing receipt should never block activation.
        try {
          const current = await caches.open(cache);
          await current.put("./.updated", new Response(release));
        } catch {}
      }
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !urls.has(event.request.url)) return;
  event.respondWith(
    caches
      .open(cache)
      .then(
        async (current) =>
          (await current.match(event.request)) || fetch(event.request),
      ),
  );
});
