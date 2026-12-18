const CACHE_NAME = "study-buddy-shell-v24";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./study-core.mjs",
  "./manifest.webmanifest",
  "./assets/lucide-sprite.svg",
  "./assets/lucide-LICENSE.txt",
  "./assets/themes/manifest.json",
  "./assets/themes/lofi-study.jpg",
  "./assets/themes/cyberpunk-neon.jpg",
  "./assets/themes/calm-rain.jpg",
  "./assets/themes/early-tech.jpg",
  "./assets/themes/frutiger-coast.jpg",
  "./assets/themes/soft-winds.jpg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(
      SHELL_FILES.map(path => new Request(new URL(path, self.location), { cache: "reload" }))
    ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match("./index.html")))
  );
});
