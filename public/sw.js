const shellCacheName = 'archive-shell-v1'
const assetCacheName = 'archive-assets-v1'
const scopeUrl = self.registration.scope
const appShellUrl = new URL('./', scopeUrl).href

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(shellCacheName).then(cache => cache.addAll([
      appShellUrl,
      new URL('manifest.webmanifest', scopeUrl).href,
      new URL('archive.svg', scopeUrl).href,
    ])),
    self.skipWaiting(),
  ]))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys
        .filter(key => key.startsWith('archive-') && ![shellCacheName, assetCacheName].includes(key))
        .map(key => caches.delete(key)),
    )).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) {
        await caches.open(shellCacheName).then(cache => cache.put(appShellUrl, response.clone()))
      }
      return response
    }).catch(async () => (await caches.match(request)) ?? (await caches.match(appShellUrl))))
    return
  }

  if (!['script', 'style', 'image', 'font', 'worker'].includes(request.destination)) return
  event.respondWith(
    caches.match(request).then(cached => cached ?? fetch(request).then(async response => {
      if (response.ok && response.type === 'basic') {
        await caches.open(assetCacheName).then(cache => cache.put(request, response.clone()))
      }
      return response
    })),
  )
})
