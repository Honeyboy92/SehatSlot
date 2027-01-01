// SehatSlot service worker - just enough caching to make the site installable as an app,
// without ever caching API responses or login state (those must always be fresh/live).
const CACHE = 'sehatslot-static-v3';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache API calls, auth, or anything cross-origin (e.g. OpenStreetMap tiles) - always go live.
  if (url.origin !== self.location.origin || /^\/(api|auth|login|register|reset-password|forgot-password|turnstile)(\/|$)/i.test(url.pathname)) return;

  // Page navigations: always try the network first so users never see a stale app shell;
  // fall back to the last cached page only if fully offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok && !res.redirected && !url.search && !/no-store|private/i.test(res.headers.get("Cache-Control") || "")) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match('/')))
    );
    return;
  }

  // Static build assets (hashed JS/CSS/fonts/images): cache-first for speed, refresh in background.
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req).then((res) => {
        if (res && res.status === 200 && !res.redirected && !/no-store|private/i.test(res.headers.get('Cache-Control') || '')) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
