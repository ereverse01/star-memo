// 별메모장이 work/star-memo/ 로 이사함 — 예전 주소에 설치된 저장본을 지우고 새 주소로 보냅니다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate('https://ereverse01.github.io/work/star-memo/');
})()));
