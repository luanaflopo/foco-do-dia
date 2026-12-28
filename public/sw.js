// Deixa o app abrir sem internet: tenta a rede primeiro e usa a cópia guardada se falhar.
const C = 'foco-1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'tecnicas.js', 'manifest.json', 'icone-180.png']))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !(u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))) return;
  e.respondWith(fetch(e.request).then(r => { const k = r.clone(); if (r.ok || r.type === 'opaque') e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
