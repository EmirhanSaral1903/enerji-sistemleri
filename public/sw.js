/*
 * Çevrimdışı çalışma için service worker.
 *  - Sayfa (navigasyon) ve meta.json: önce ağ, ağ yoksa önbellekteki sürüm.
 *  - Derlenmiş kod (assets/, adları içerik özetli): önce önbellek.
 *  - NASA verisi ve dokular (data/, textures/): önbellekten hemen verilir, arkada ağdan tazelenir
 *    (yeni yayında aynı adlı dosya değişirse bir sonraki açılışta güncel olur).
 *  - Eşleştirmede Vary yok sayılır: modül betikleri Origin başlığıyla istenir, kurulumdaki istekte bu başlık yoktur.
 * Bir kez açılan her şey (ziyaret edilen Mars parçaları dahil) internet olmadan da kullanılabilir.
 */
// Derlemede precache.json'un özetiyle değiştirilir (vite.config.ts)
const VERSION = 'dev'
const PAGE = `page-${VERSION}`
const STATIC = `static-${VERSION}`
const DATA = `data-${VERSION}`
const scope = new URL(self.registration.scope)

// Kurulumda sayfa, derlenmiş kod ve açılış verisi önbelleğe alınır: ilk ziyaretten sonra internet gerekmez
self.addEventListener('install', (e) => {
  e.waitUntil(
    fetch(`${scope.pathname}precache.json`, { cache: 'no-cache' })
      .then((r) => r.json())
      .then(async (list) => {
        const abs = (p) => `${scope.pathname}${p}`
        await (await caches.open(PAGE)).add(scope.pathname)
        await (await caches.open(STATIC)).addAll(list.assets.filter((p) => p).map(abs))
        await (await caches.open(DATA)).addAll(list.data.map(abs))
      })
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![PAGE, STATIC, DATA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const put = (cache, req, res) => {
  if (res.ok && res.type === 'basic') caches.open(cache).then((c) => c.put(req, res.clone()))
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || !url.pathname.startsWith(scope.pathname)) return
  const rel = url.pathname.slice(scope.pathname.length)

  // Veri tanımı (meta.json) her zaman önce ağdan: yeni yayında eklenen haritalar hemen görünür
  if (req.mode === 'navigate' || rel.endsWith('.json')) {
    e.respondWith(
      fetch(req)
        .then((res) => (req.mode === 'navigate' ? put(PAGE, scope.pathname, res) : put(DATA, req, res)))
        .catch(() => caches.match(req.mode === 'navigate' ? scope.pathname : req, { ignoreVary: true })),
    )
    return
  }
  if (rel.startsWith('assets/') || rel === 'manifest.webmanifest' || rel.startsWith('icon')) {
    e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req).then((res) => put(STATIC, req, res))))
    return
  }
  if (rel.startsWith('data/') || rel.startsWith('textures/') || rel === 'og.jpg') {
    e.respondWith(
      caches.open(DATA).then((c) =>
        c.match(req, { ignoreVary: true }).then((hit) => {
          const net = fetch(req)
            .then((res) => {
              if (res.ok) c.put(req, res.clone())
              return res
            })
            .catch(() => hit)
          return hit ?? net
        }),
      ),
    )
  }
})
