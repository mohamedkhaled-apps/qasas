/* Qasas service worker: app shell cache + offline fallback. */
const VERSION = 'qasas-v10';
const SHELL = [
  '/', '/index.html', '/css/app.css?v=9', '/js/app.js?v=9', '/js/admin.js?v=9',
  '/manifest.webmanifest', '/img/logo.svg', '/img/icon-192.png', '/img/icon-512.png',
  '/img/icon-maskable-512.png', '/img/apple-touch-icon.png',
  '/fonts/cairo-arabic.woff2', '/fonts/cairo-latin.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API: always network. Never serve stale business data.
  if (url.pathname.startsWith('/api/')) return;

  // Navigations: network first, fall back to the cached shell (hash routes work offline).
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put('/index.html', fresh.clone());
        return fresh;
      } catch {
        const cache = await caches.open(VERSION);
        return (await cache.match('/index.html')) || Response.error();
      }
    })());
    return;
  }

  // Static assets: cache first, refresh in the background.
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    if (hit) {
      fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); }).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok && (url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/img/') || url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/css/') || url.pathname.startsWith('/js/'))) {
        cache.put(req, res.clone());
      }
      return res;
    } catch {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
