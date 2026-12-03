// Cache-first service worker. Bump VERSION on every release (tools/release.py does it) so installed
// phones download the new files; the old cache is deleted when the new worker activates.
const VERSION = 'liftlog-v28';
const FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './updates.js',
  './sync-core.js',
  './config.js',
  './drive.js',
  './store.js',
  './vendor/body-muscles.umd.min.js',
  './female.js',
  './fonts/archivo-variable.woff2',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];
self.addEventListener('install', e =>
  e.waitUntil(
    caches
      .open(VERSION)
      // cache: 'reload' skips the browser's HTTP cache (GitHub Pages lets it keep files for 10 minutes),
      // so a new version never stores stale copies of the old files.
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  )
);
self.addEventListener('activate', e =>
  e.waitUntil(
    caches
      .keys()
      .then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x))))
      .then(() => clients.claim())
  )
);
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Only the app's own files: Google sign-in and Drive requests (which carry the user's token and data) go straight
  // to the network, never into the cache.
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
