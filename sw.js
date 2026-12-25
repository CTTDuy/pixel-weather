// Giữ một bản của trang để app mở được khi mất mạng. Không đụng tới dự báo: phần đó trang tự lưu.
const CACHE = 'pixel-weather-1', FILES = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pixel-weather-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), page = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  const key = page ? './' : e.request;
  // Có mạng thì luôn lấy bản mới; mất mạng mới dùng bản đã giữ.
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
    return r;
  }).catch(async err => (await caches.match(key)) || Promise.reject(err)));
});
