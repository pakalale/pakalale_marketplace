// Pakalale service worker.
//
// It only steps in when a page can't be loaded, to show the offline page.
// API responses and real pages are deliberately never cached: prices, stock and
// orders must be fresh, and a shared phone must not show the last user's pages.

// Change the version whenever a file in OFFLINE_FILES changes.
const CACHE = "pakalale-offline-v1";
const OFFLINE_URL = "/offline.html";
const OFFLINE_FILES = [OFFLINE_URL, "/brand/logo-dark.webp"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(OFFLINE_FILES.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith("pakalale-") && name !== CACHE).map((name) => caches.delete(name))
      );
      // Lets the browser request the page while this worker is still starting up.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

async function loadPage(event) {
  try {
    return (await event.preloadResponse) || (await fetch(event.request));
  } catch {
    return (await caches.match(OFFLINE_URL)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // /api/ navigations are sign-in redirects, which the browser handles itself.
    if (request.method === "GET" && !url.pathname.startsWith("/api/")) event.respondWith(loadPage(event));
    return;
  }

  // The offline page's own logo has to come from the cache when there is no network.
  if (url.pathname !== OFFLINE_URL && OFFLINE_FILES.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  }
});
