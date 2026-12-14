// 별메모장 — 오프라인에서도 열리도록 앱 파일을 저장해 둡니다.
const CACHE = 'smemo-v2';
const ASSETS = ['./', './index.html', './config.js', './dropbox.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 같은 주소(ereverse01.github.io)의 다른 앱 저장본은 건드리지 않음
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('smemo-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (!new URL(req.url).pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // 화면(HTML)은 인터넷이 되면 최신 것을, 안 되면 저장해 둔 것을 씁니다.
  if (req.url.endsWith('/config.js')) { e.respondWith(fetch(req).catch(() => caches.match(req))); return; }
  if (req.url.includes('/oauth.html')) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const net = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3500))]);
        if (net.ok) cache.put('./index.html', net.clone());
        return net;
      } catch (err) {
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith(caches.match(req, { cacheName: CACHE }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
