const SHELL = 'briefs-shell-v3';
const FILES = ['./', 'style.css', 'app.js', 'render.js', 'visuals.js', 'crypto.js', 'manifest.webmanifest', 'icon-180.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('briefs-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

// App files: network first so updates land at once, cache when offline. Report data is handled by app.js.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(4000) });
      if (r.ok) c.put(key, r.clone());
      return r;
    } catch { return (await c.match(key)) || Response.error(); }
  })());
});

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'New report', { body: d.body || '', icon: 'icon-180.png', tag: d.id || 'briefs', data: { id: d.id || '' } }),
    self.navigator.setAppBadge ? self.navigator.setAppBadge(1).catch(() => {}) : 0
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data?.id || '';
  e.waitUntil((async () => {
    const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (w) { w.postMessage({ open: id }); return w.focus(); }
    return self.clients.openWindow('./?i=' + encodeURIComponent(id));
  })());
});
