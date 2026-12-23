// Shows notifications, and a page of its own when Almanac doesn't answer. It keeps no copy of the
// dashboard: that would leave private numbers on the phone and show old ones.
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open('offline').then((cache) => cache.add('/offline.html')))
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return
  // While the app restarts, the server in front of it answers with an empty page. In an installed
  // app that is a white screen with no way to reload.
  const answer = async () => {
    const response = await fetch(event.request).catch(() => null)
    if (response && ![502, 503, 504].includes(response.status)) return response
    return (await caches.match('/offline.html')) ?? response ?? Response.error()
  }
  event.respondWith(answer())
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
