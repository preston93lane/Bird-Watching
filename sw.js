// Offline shell: serve cached app files instantly, refresh them in the background.
const CACHE = 'birdbook-v1';
const SHELL = /fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !SHELL.test(url.host))) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    e.waitUntil(net.catch(() => {}));
    return hit || net;
  }));
});
