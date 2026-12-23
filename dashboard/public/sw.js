// Shows notifications, and a page of its own when there is no connection. It keeps no copy of the
// dashboard: that would leave private numbers on the phone and show old ones.
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open('offline').then((cache) => cache.add('/offline.html')))
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')))
})

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/email-logo-reversed.png', // Android uses only its shape
      data: { url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { pathname, search } = new URL(event.notification.data.url)
  event.waitUntil(self.clients.openWindow(pathname + search))
})
