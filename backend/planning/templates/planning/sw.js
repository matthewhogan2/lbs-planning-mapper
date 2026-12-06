{% load static %}// sw.js: Planning Watch service worker.
// Served from /sw.js (not /static/) so it controls the whole site.
//
// Strategy:
//   - App files (page, CSS, JS) and API data: network first, cache as fallback.
//     So you always get the newest version online, and the last version offline.
//   - Map tiles and CDN libraries (Leaflet, Bootstrap): cache first, they rarely change.
//   - Login, logout and admin pages are never cached.

const VERSION = "v4"; // bump this to throw away old caches after a big change
const APP_CACHE = `pw-app-${VERSION}`;
const TILE_CACHE = "pw-tiles";
const MAX_TILES = 400; // keep the tile cache from growing forever

// Saved when the service worker installs, so the app opens offline straight away
const APP_SHELL = [
  "/",
  "{% static 'planning/css/map.css' %}",
  "{% static 'planning/js/main.js' %}",
  "{% static 'planning/js/api.js' %}",
  "{% static 'planning/js/ui.js' %}",
  "{% static 'planning/js/layers.js' %}",
  "{% static 'planning/js/queries.js' %}",
  "{% static 'planning/js/draw.js' %}",
  "{% static 'planning/js/watches.js' %}",
  "{% static 'planning/js/locate.js' %}",
  "{% static 'planning/js/pwa.js' %}",
  "{% static 'planning/js/mobile.js' %}",
  "{% static 'planning/icons/icon-192.png' %}",
  "{% static 'planning/js/alerts.js' %}",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting(); // use the new version straight away
});

self.addEventListener("activate", (event) => {
  // Delete caches from older versions
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== APP_CACHE && n !== TILE_CACHE).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // never cache POST/DELETE (saving areas etc.)

  const url = new URL(request.url);

  // Map tiles: OpenStreetMap and Esri satellite
  if (url.hostname.endsWith("tile.openstreetmap.org") || url.hostname === "server.arcgisonline.com") {
    event.respondWith(cacheFirst(request, TILE_CACHE, MAX_TILES));
    return;
  }

  // Leaflet, Leaflet.draw and Bootstrap from their CDNs: versioned URLs, safe to keep
  if (url.origin !== self.location.origin) {
    event.respondWith(cacheFirst(request, APP_CACHE));
    return;
  }

  // Login, logout and admin must always come from the server
  if (url.pathname.startsWith("/api-auth/") || url.pathname.startsWith("/admin/")) return;

  // Everything else on our site: the page, static files and API data
  event.respondWith(networkFirst(request, APP_CACHE));
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    // Offline: use the saved copy. For page loads, any saved copy of the app will do.
    const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    await cache.put(request, response.clone());
    if (maxEntries) trim(cache, maxEntries);
  }
  return response;
}

// Remove the oldest entries once a cache gets too big
async function trim(cache, maxEntries) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - maxEntries))) {
    await cache.delete(key);
  }
}