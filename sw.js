/*
 * sw.js — lets the app open with no signal.
 *
 * It keeps a copy of the app's own files (this site only). Each time the app opens,
 * it tries the internet first and saves the newest copy; with no signal it uses the saved one.
 * It never touches requests to Google (the web app), so no list data or token is kept here.
 * The app keeps its last data on the phone itself, so lists still show offline.
 *
 * After changing any app file, bump VERSION so phones drop the old copy.
 */
const VERSION = 'fb-app-9';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  // Only this site's own files. Google (the web app, fonts) goes straight to the internet.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then(cache => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then(hit => hit || (req.mode === 'navigate' ? caches.match('./') : undefined))
        .then(hit => hit || Response.error()))
  );
});
