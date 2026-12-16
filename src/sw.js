/* global CACHE, PRECACHE */
// The offline shell. The build (vite.config.ts) prepends CACHE, named for this build, and PRECACHE,
// the page, its scripts and styles and its Latin fonts, so every deploy installs as one new cache and
// the previous one is dropped when it activates. Everything else is kept as it is first fetched.

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  // The page comes from the network first, so a deploy shows on the next launch; offline, the cached
  // page, which is the one this build's cached scripts belong to.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./')))
    return
  }
  // Everything else is content-hashed or never changes within a build: the cache first.
  event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone()
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)))
    }
    return response
  })))
})
