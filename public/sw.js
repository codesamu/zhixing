const CACHE = 'zhixing-v18';

const ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/icons/icon-32.png',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/js/app.js',
  '/js/api.js',
  '/js/ui.js',
  '/js/dict.js',
  '/js/speech.js',
  '/js/drills.js',
  '/js/pinyin.js',
  '/js/views/auth.js',
  '/js/views/today.js',
  '/js/views/basics.js',
  '/js/views/review.js',
  '/js/views/write.js',
  '/js/views/read.js',
  '/js/views/computer.js',
  '/js/views/speak.js',
  '/js/views/add.js',
  '/js/views/progress.js',
  '/js/views/dict.js'
];

// Code has to come from the network or a new deploy is invisible until the
// service worker itself is replaced; images can come straight from the cache.
const FRESH = (url) =>
  url.pathname === '/' ||
  url.pathname === '/index.html' ||
  url.pathname.endsWith('.js') ||
  url.pathname.endsWith('.css') ||
  url.pathname === '/manifest.webmanifest';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' skips the browser's HTTP cache, and one missing asset
      // must not fail the whole install and leave the old worker in charge.
      .then((cache) =>
        Promise.allSettled(ASSETS.map((u) => cache.add(new Request(u, { cache: 'reload' }))))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Progress lives on the local server; never serve it from the cache.
  if (url.pathname.startsWith('/api/')) return;

  if (FRESH(url)) {
    event.respondWith(
      // no-store skips the browser HTTP cache too: the CDN answers .js with a
      // 4-hour max-age, so a plain fetch could replay yesterday's bundle.
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req)
            .then((hit) => hit || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error()))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
