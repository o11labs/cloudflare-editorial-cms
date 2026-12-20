const CACHE_NAME = "cms-offline-v1";
const PRECACHE_URLS = [
  "/saved",
  "/manifest.webmanifest",
  "/images/covers/newsroom.jpg",
  "/images/covers/technology.jpg",
  "/images/covers/world.jpg",
  "/images/covers/culture.jpg",
  "/images/covers/sports.jpg",
  "/images/covers/video.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/preview/")
  ) {
    return;
  }

  const shouldCache =
    url.pathname.startsWith("/article/") ||
    url.pathname === "/saved" ||
    url.pathname.startsWith("/images/covers/");

  if (!shouldCache) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(req, copy))
            .catch(() => undefined);
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        return cached || caches.match("/saved") || Response.error();
      }),
  );
});
