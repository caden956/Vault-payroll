/* Keeps the app on the device so it opens at once and works offline. The journal itself is never here: it lives in the app's own storage. */
const SHELL = 'vault-shell-ac3d46de05', FILES = ["./","style.css","ledger.js","store.js","charts.js","app.js","fonts/figtree.woff2","manifest.webmanifest","icon-180.png","icon-512.png"]

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('vault-shell-') && k !== SHELL) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith((async () => {
    const c = await caches.open(SHELL)
    return (await c.match(e.request.mode === 'navigate' ? './' : e.request)) || fetch(e.request)
  })())
})
