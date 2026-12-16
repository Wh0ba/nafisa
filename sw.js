const prefix = 'nafisa:' + self.registration.scope + ':'
const nameOfCache = prefix + '8b7093e3afd0281b08e8a458dee413eb815c2342cdb75c55298bc25f5482aa65'
const paths = ["index.html","style.css","app.webmanifest","NAFISA_ROSTER_TEMPLATE.csv","NAFISA_DB_SEED_TEMPLATE.json","180.png","192.png","512.png","main.js","sync.js","ui.js","db.js","domain.js","files.js","register.js","import.js","backup.js","sqlite.js","delta.js"].map((p) => new URL(p, self.registration.scope).href)
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(nameOfCache)
      await cache.addAll(
        paths.map((url) => new Request(url, { cache: 'reload' })),
      )
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== nameOfCache)
          await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url =
    req.mode === 'navigate'
      ? new URL('index.html', self.registration.scope).href
      : req.url
  if (paths.includes(url))
    event.respondWith(
      caches
        .open(nameOfCache)
        .then(async (c) => (await c.match(url)) || fetch(req)),
    )
})
self.addEventListener('message', (event) => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting())
  if (event.data === 'verify')
    event.waitUntil(
      (async () => {
        const cache = await caches.open(nameOfCache)
        const missing = []
        for (const path of paths)
          if (!(await cache.match(path))) missing.push(path)
        if (missing.length)
          try {
            await cache.addAll(missing)
          } catch {
            event.source.postMessage('missing')
            return
          }
        event.source.postMessage('ready')
      })(),
    )
})
