/* Keeps the app on the device so it opens at once and works offline. The journal itself is never here: it lives in the app's own storage. */
const VERSION = '0b884f8d0f', SHELL = 'vault-shell-' + VERSION, FILES = ["./","open.html","style.css","ledger.js","store.js","charts.js","app.js","fonts/figtree.woff2","manifest.webmanifest","icon-180.png","icon-512.png"]

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL)
  await Promise.all(FILES.map(async f => {
    const r = await fetch(f + '?v=' + VERSION, { cache: 'reload' })        // an address no cache on the way has seen, so old and new files never mix
    if (!r.ok) throw Error('Could not fetch ' + f)
    await c.put(f, r)
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('vault-shell-') && k !== SHELL) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith((async () => {
    const c = await caches.open(SHELL)
    const page = e.request.mode === 'navigate' && (new URL(e.request.url).pathname.endsWith('/open.html') ? 'open.html' : './')
    return (await c.match(page || e.request)) || fetch(e.request)
  })())
})
