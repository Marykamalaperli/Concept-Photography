const cacheName = 'concept-offline-v6';
const offlinePage = new URL('offline.html', self.registration.scope);
const offlineFiles = ['theme.js', 'access.css', 'brand-mark.png'].map((path) => new URL(path, self.registration.scope).href);
const nohemi = new URL('fonts/nohemi/Nohemi-VF-BF6438cc58ad63d.ttf', self.registration.scope).href;

async function updateCache(cache, request) {
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll([offlinePage.href, ...offlineFiles]);
  // Source-only builds can run before the licensed font has been installed.
  await updateCache(cache, nohemi).catch(() => {});
})()));
self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith('concept-offline-') && key !== cacheName)
    .map((key) => caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method === 'GET' && request.url === nohemi) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) ?? updateCache(cache, request);
    })());
    return;
  }
  if (request.method === 'GET' && offlineFiles.includes(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return updateCache(cache, request).catch(async () => (await cache.match(request)) ?? Response.error());
    })());
    return;
  }
  if (request.mode !== 'navigate' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(offlinePage.href)) ??
    new Response('The workspace is offline.', { status: 503 })));
});

self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data?.json();
  } catch {
    return;
  }
  if (!data || typeof data.title !== 'string' || typeof data.body !== 'string') return;

  const icon = new URL('app-icon-192.png', self.registration.scope).href;
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    tag: data.tag,
    icon,
    badge: new URL('brand-mark.png', self.registration.scope).href,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('./#notifications', self.registration.scope);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => client.url.startsWith(self.registration.scope));
    if (existing) {
      await existing.navigate(url.href);
      await existing.focus();
    } else {
      await self.clients.openWindow(url.href);
    }
  })());
});
