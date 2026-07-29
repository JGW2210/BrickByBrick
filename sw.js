/* =========================================================================
   sw.js — offline shell.

   Caches the app itself so it opens instantly and works with no connection.
   It deliberately never touches api.github.com: sync is app.js's job, and a
   cached gist response would be worse than no response at all.

   Bump CACHE when any shell file changes.
   ========================================================================= */

const CACHE = 'brick-tower-v1';

const SHELL = [
  './',
  './index.html',
  './base.css',
  './theme-brick.css',
  './styles.css',
  './app.js',
  './tower.js',
  './charts.js',
  './data.js',
  './manifest.json',
  './icon.svg',
  './icon-maskable.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* Anything off this origin, including the gist API and the font CDN, goes
     straight to the network. The app handles its own failure modes. */
  if (url.origin !== self.location.origin) return;

  /* Navigations fall back to the cached shell, so a cold start with no
     connection still opens on the tower rather than a browser error page. */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(res => {
          caches.open(CACHE).then(c => c.put('./index.html', res.clone()));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  /* Shell assets: serve from cache, refresh in the background. */
  event.respondWith(
    caches.match(request).then(hit => {
      const network = fetch(request)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(request, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
