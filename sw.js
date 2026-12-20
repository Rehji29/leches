const CACHE_NAME = 'shape-match-shell-v7';
const APP_FILES = [
  './', './index.html', './styles.css', './app.js?v=shared-data-2', './shared.js?v=shared-data-2',
  './teacher.html', './teacher.js?v=shared-data-2', './teacher.css', './manifest.webmanifest', './icons/shape-match.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('shape-match-') && key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

// Network first (so updates arrive), cache as the offline fallback.
// Every page/file is cached under its OWN URL, and only successful responses are stored.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then(cached => cached || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
