// Opens the planner with no signal: the page, places, saved trips and map tiles you've already looked at.
const APP = 'road-app-5', TILES = 'road-tiles-1', MAX = 1500;
const FILES = ['./', 'app.js', 'style.css', 'manifest.webmanifest', 'icon.svg', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/league-gothic-latin-400-normal.woff2', ...[400, 600, 800].map(w => `vendor/national-park-latin-${w}-normal.woff2`), ...['parks', 'live-parks', 'icons', 'museums', 'landmarks', 'towns'].map(n => `data/${n}.json`)];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('road-') && n !== APP && n !== TILES).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.hostname === 'tile.openstreetmap.org') {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()).then(async () => { const k = await c.keys(); if (k.length > MAX) await Promise.all(k.slice(0, 200).map(x => c.delete(x))); }).catch(() => {}); }
      return r;
    }));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(APP).then(c => c.put(e.request, copy))); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
  }
});
