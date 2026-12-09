const CACHE_NAME = 'meesho-oms-shell-v2';
const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_URLS.map(async (url) => {
          const res = await fetch(url, { cache: 'reload' });
          if (res.ok) await cache.put(url, res);
        }),
      ),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first so new Netlify deploys load immediately,
  // with reliable async fallback to cached app shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(request);
          const contentType = networkRes.headers.get('content-type') || '';
          if (networkRes.ok && contentType.includes('text/html')) {
            const cache = await caches.open(CACHE_NAME);
            cache.put('/index.html', networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          const cached =
            (await caches.match('/index.html')) || (await caches.match('/'));
          return (
            cached ||
            new Response('Offline — reconnect to internet and refresh.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        }
      })(),
    );
    return;
  }

  // Immutable hashed Vite bundles in /assets/: cache-first when valid non-HTML response.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const networkRes = await fetch(request);
        const contentType = networkRes.headers.get('content-type') || '';
        if (networkRes.ok && !contentType.includes('text/html')) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      })(),
    );
  }
});
