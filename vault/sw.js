/* Keeps the app on the device so it opens at once and works offline. What you enter is never here: it lives in the app's own storage. */
const VERSION = 'd4071fea52', NAME = 'vault-shell-', SHELL = NAME + VERSION, FILES = ["./","open.html","style.css","ledger.js","store.js","charts.js","app.js","fonts/figtree.woff2"], EXTRA = ["manifest.webmanifest","icon-180.png","icon-512.png"]

async function get(f) {                                                    // a weak connection gets four tries
  for (let i = 1; ; i++) try {
    const r = await fetch(f + '?v=' + VERSION, { cache: 'reload' })        // an address no cache on the way has seen, so old and new files never mix
    if (!r.ok || r.redirected) throw Error('Could not fetch ' + f)         // a sign-in page from the Wi-Fi is not the app
    return r
  } catch (e) { if (i === 4) throw e; await new Promise(go => setTimeout(go, 400 * 2 ** i)) }
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL)
  await Promise.all([...FILES.map(async f => c.put(f, await get(f))), ...EXTRA.map(f => get(f).then(r => c.put(f, r)).catch(() => {}))])   // without an icon the app still opens
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(NAME) && k !== SHELL) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  const at = new URL(e.request.url).pathname, page = e.request.mode === 'navigate' && !/\.(?!html$)\w+$/.test(at) && (at.endsWith('/open.html') ? 'open.html' : './')
  e.respondWith((async () => {
    try { const kept = await (await caches.open(SHELL)).match(page || e.request); if (kept) return kept } catch {}   // storage that cannot be read must not stop the app
    return fetch(e.request)
  })())
})
