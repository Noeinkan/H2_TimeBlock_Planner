/*
 * TimeBlock Planner service worker. Hand-written, no build step.
 *
 * Purpose: the installed app still opens without a connection and shows the
 * last data loaded on this device. Read-only: writes (POST, PUT, PATCH,
 * DELETE) always go straight to the network and simply fail when offline.
 *
 * Bump VERSION when this file's caching rules change. The new worker installs,
 * takes over, and deletes every cache of other versions. An ordinary deploy
 * needs no bump: navigations are network-first and refresh the cached shell,
 * and Vite's hashed /assets/* files arrive under new URLs.
 */
const VERSION = "v1";

const CACHE_PREFIX = "timeblock-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const ASSET_CACHE = `${CACHE_PREFIX}assets-${VERSION}`;
const API_CACHE = `${CACHE_PREFIX}api-${VERSION}`;
const CURRENT_CACHES = [SHELL_CACHE, ASSET_CACHE, API_CACHE];

const SHELL_URL = "/";
const MAX_ASSET_ENTRIES = 80;

// Precached alongside the shell; served from the network, cache as fallback.
const STATIC_PATHS = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon-180.png",
];

// Requests that change who is signed in: the offline copy of the previous
// session's data is dropped as soon as one is sent.
const SESSION_CHANGE_PATHS = ["/api/auth/login", "/api/auth/logout"];

/** GET endpoints whose last good response is kept for offline reading. */
function isCacheableApi(pathname) {
  return (
    pathname.startsWith("/api/day/") ||
    pathname === "/api/week" ||
    pathname.startsWith("/api/week/") ||
    pathname === "/api/stats" ||
    pathname.startsWith("/api/stats/") ||
    pathname === "/api/templates" ||
    pathname === "/api/auth/me"
  );
}

/** Every /assets/... URL referenced by src="" or href="" in the shell HTML. */
function assetUrlsIn(html) {
  const urls = new Set();
  const pattern = /\b(?:src|href)\s*=\s*["'](\/assets\/[^"'?#]+)["']/g;
  let match;
  while ((match = pattern.exec(html)) !== null) urls.add(match[1]);
  return [...urls];
}

function isHtml(response) {
  return (response.headers.get("Content-Type") || "").includes("text/html");
}

async function clearApiCaches() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(`${CACHE_PREFIX}api-`)).map((name) => caches.delete(name))
  );
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  // keys() lists entries in insertion order, so the oldest go first.
  for (let i = 0; i < keys.length - maxEntries; i++) await cache.delete(keys[i]);
}

async function precache() {
  const shellResponse = await fetch(SHELL_URL, { cache: "reload" });
  if (!shellResponse.ok) throw new Error(`Shell precache failed with ${shellResponse.status}`);
  const html = await shellResponse.clone().text();

  // The shell is useless offline without its scripts and styles: if any of
  // them fails, the install fails and the browser retries on a later visit.
  const assetCache = await caches.open(ASSET_CACHE);
  await assetCache.addAll(assetUrlsIn(html));

  const shellCache = await caches.open(SHELL_CACHE);
  await shellCache.put(SHELL_URL, shellResponse);

  // Icons and the manifest are nice to have: a missing one must not block
  // the install.
  await Promise.all(
    STATIC_PATHS.map(async (path) => {
      try {
        const response = await fetch(path, { cache: "reload" });
        if (response.ok) await shellCache.put(path, response);
      } catch {
        /* optional */
      }
    })
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_API_CACHE") {
    event.waitUntil(clearApiCaches());
  }
});

/** Navigations: network first, refresh the cached shell, fall back to it offline. */
async function handleNavigation(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok && !response.redirected && isHtml(response)) {
      // Clone now: the body is handed to the page as soon as this returns.
      const copy = response.clone();
      event.waitUntil(
        caches
          .open(SHELL_CACHE)
          .then((cache) => cache.put(SHELL_URL, copy))
          .catch(() => {})
      );
    }
    return response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match(SHELL_URL)) || Response.error();
  }
}

/** Hashed build files never change under the same URL: cache first. */
async function handleAsset(event) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  try {
    const response = await fetch(event.request);
    // An HTML answer here is the SPA fallback for a missing file, not the asset.
    if (response.ok && !isHtml(response)) {
      const copy = response.clone();
      event.waitUntil(
        cache
          .put(event.request, copy)
          .then(() => trimCache(cache, MAX_ASSET_ENTRIES))
          .catch(() => {})
      );
    }
    return response;
  } catch {
    return Response.error();
  }
}

/** Readable API data: network first, last good copy when the network fails. */
async function handleApi(event) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(event.request);
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(cache.put(event.request, copy).catch(() => {}));
    } else if (response.status === 401) {
      // The session is gone: nothing cached for it should stay readable.
      event.waitUntil(clearApiCaches().catch(() => {}));
    }
    return response;
  } catch {
    return (await cache.match(event.request)) || Response.error();
  }
}

/** Manifest and icons: network first, precached copy when offline. */
async function handleStatic(event) {
  try {
    return await fetch(event.request);
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match(event.request)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method !== "GET") {
    // Not answered here: the request goes to the network untouched.
    if (SESSION_CHANGE_PATHS.includes(url.pathname)) {
      event.waitUntil(clearApiCaches().catch(() => {}));
    }
    return;
  }

  if (request.mode === "navigate") {
    if (!url.pathname.startsWith("/api/")) event.respondWith(handleNavigation(event));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(handleAsset(event));
    return;
  }
  if (isCacheableApi(url.pathname)) {
    event.respondWith(handleApi(event));
    return;
  }
  if (STATIC_PATHS.includes(url.pathname)) {
    event.respondWith(handleStatic(event));
  }
  // Everything else: network, untouched.
});
