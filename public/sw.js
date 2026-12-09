const CACHE = 'zhixing-v6';

const ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => {})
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
        .catch(() => hit || caches.match('/index.html'));

      return hit || network;
    })
  );
});
