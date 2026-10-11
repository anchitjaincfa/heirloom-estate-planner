// Increment CACHE whenever the app shell changes. A complete cache installs atomically.
const CACHE = 'heirloom-shell-v3';
const SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/src/app.js',
  '/src/store.js',
  '/src/export.js',
  '/manifest.webmanifest',
  '/icon.svg'
];
const ALLOWED = new Set(SHELL);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Failure keeps the previous working service worker and its cache active.
    await cache.addAll(SHELL);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('heirloom-shell-') && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search || !ALLOWED.has(url.pathname)) return;
  // Only the static shell is cached. API calls, photos, and estate data are excluded.
  event.respondWith((async () => {
    const cached = await caches.match(url.pathname);
    return cached || fetch(request);
  })());
});
