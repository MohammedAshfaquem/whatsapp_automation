/* Deliberately never cache authenticated HTML, APIs, messages or media. */
const CACHE = 'wa-automation-shell-v1';
const OFFLINE = '/static/pwa/offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('wa-automation-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' && new URL(event.request.url).pathname.startsWith('/app/')) {
    event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
  }
});
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { /* generic alert */ }
  event.waitUntil(self.registration.showNotification(data.title || 'WhatsApp Automation', {
    body: data.body || 'New message in your business inbox.',
    icon: '/static/pwa/icon-192.png', badge: '/static/logo-32.png',
    tag: data.tag || 'inbox', data: {url: data.url || '/app/inbox'},
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  let target = new URL(event.notification.data?.url || '/app/inbox', self.location.origin);
  if (target.origin !== self.location.origin || !target.pathname.startsWith('/app/')) {
    target = new URL('/app/inbox', self.location.origin);
  }
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(async clients => {
    const existing = clients.find(client => new URL(client.url).pathname.startsWith('/app/'));
    if (existing) {
      await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
