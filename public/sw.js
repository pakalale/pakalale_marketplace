// Pakalale service worker.
//
// It shows push notifications, and an offline page when a page can't be loaded.
// API responses and real pages are deliberately never cached: prices, stock and
// orders must be fresh, and a shared phone must not show the last user's pages.

// Change the version whenever a file in OFFLINE_FILES changes.
const CACHE = "pakalale-offline-v2";
const OFFLINE_URL = "/offline.html";
const OFFLINE_FILES = [OFFLINE_URL, "/brand/pakalale-mark-small-on-light.png"];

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

// Safari stops delivering to apps that receive a push without showing it, so the
// "already in the app" shortcut below is only for other browsers.
const MUST_ALWAYS_SHOW = /iPhone|iPad|Macintosh(?!.*(Chrome|Firefox))/.test(self.navigator.userAgent);

async function showPush(event) {
  let data = {};
  try {
    data = event.data.json();
  } catch {
    // Still show something: browsers penalise silent pushes.
  }

  if (!MUST_ALWAYS_SHOW) {
    // Someone using the app right now already gets the live toast and badge.
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.some((client) => client.focused && client.visibilityState === "visible")) return;
  }

  await self.registration.showNotification(data.title || "Pakalale", {
    body: data.body || "You have a new notification.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url: data.url || "/" },
    // renotify: make a sound again when a tagged notification is replaced.
    ...(data.tag ? { tag: data.tag, renotify: true } : {}),
  });
}

self.addEventListener("push", (event) => event.waitUntil(showPush(event)));

async function openFromNotification(path) {
  let url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin) url = new URL("/", self.location.origin);

  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const alreadyThere = windows.find((client) => client.url === url.href);
  if (alreadyThere) return alreadyThere.focus();

  if (windows.length) {
    try {
      const client = await windows[0].focus();
      return await client.navigate(url.href);
    } catch {
      // Some windows can't be reused, for example one this worker doesn't control.
    }
  }
  return self.clients.openWindow(url.href);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openFromNotification(event.notification.data?.url || "/"));
});
