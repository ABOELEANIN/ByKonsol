// ByKonsol My MAP storage (service worker). It keeps the map engine, world shapes and NASA satellite pictures in this
// browser, so My MAP opens fast and only fetches what it has not seen. It only touches these public map files;
// every other request of the app goes to the network as before. (v4, 25 Dec: 8 GB; a computer downloads the whole Earth to level 8, a few minutes at a time; v5, 27 Dec: tells the page how far it is; v6, 27 Dec: close-ups of whole countries)
const LIB = 'bykmap-lib-1' // map engine + world shapes (never change: versioned URLs)
const KEEP = 'bykmap-keep-1' // whole world at low detail + the home country (downloaded in the background)
const CLOSE = 'bykmap-close-1' // close-ups of whole countries, hundreds of thousands: apart, so that KEEP stays quick to open
const SEEN = 'bykmap-seen-1' // every other picture looked at, oldest removed first
const APP = 'bykapp-files-1' // the app's own built files (/_next/static: names change with every release) + fonts + icons
const ALL = [LIB, KEEP, CLOSE, SEEN]
const LIMIT = 8192 * 1024 * 1024 // storage this site may use (8 GB, a limit and not the size of the download); above it the oldest SEEN pictures are removed
const CDN = 'https://cdn.jsdelivr.net/npm/'
const LIBS = ['cesium@1.148.1/', 'world-atlas@2.0.2/', 'three@0.159.0/', 'leaflet@1.9.4/'].map(p => CDN + p)
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if ((k.startsWith('bykmap-') && !ALL.includes(k)) || (k.startsWith('bykapp-') && k !== APP))
          await caches.delete(k)
      await self.clients.claim()
    })(),
  ),
)

const isLib = u => LIBS.some(p => u.startsWith(p))
const isTile = u => u.startsWith(GIBS)
// app files that never change under the same address: Next.js build files (hashed names), Google fonts, PWA icons
const isApp = u =>
  (u.startsWith(self.location.origin + '/_next/static/') ||
    u.startsWith(self.location.origin + '/pwa/') ||
    u.startsWith(self.location.origin + '/icons/') ||
    u.startsWith('https://fonts.gstatic.com/')) &&
  !u.includes('/_next/static/development/')
const APP_MAX = 3000 // files kept; older releases' files are removed first
const good = r => r && r.ok && r.type !== 'opaque' && r.status === 200

let puts = 0,
  trimming = null
async function trim() {
  if (trimming) return trimming
  trimming = (async () => {
    try {
      const est = await navigator.storage.estimate()
      if (!est.usage || est.usage < LIMIT) return
      const c = await caches.open(SEEN)
      const keys = await c.keys() // oldest first
      let over = est.usage - LIMIT * 0.9,
        i = 0
      while (over > 0 && i < keys.length) {
        const r = await c.match(keys[i])
        const n = r ? Number(r.headers.get('x-byk-n') || 40000) : 0
        await c.delete(keys[i])
        over -= n
        i++
      }
    } catch (_) {
    } finally {
      trimming = null
    }
  })()
  return trimming
}

async function store(name, req, res) {
  const b = await res.blob()
  const h = new Headers(res.headers)
  h.set('x-byk-n', String(b.size))
  const c = await caches.open(name)
  await c.put(req, new Response(b, { status: 200, statusText: 'OK', headers: h }))
  if (name === SEEN && ++puts % 40 === 0) trim()
  if (name === APP && ++appPuts % 50 === 0) trimApp()
}
let appPuts = 0
async function trimApp() {
  try {
    const c = await caches.open(APP)
    const keys = await c.keys() // oldest first
    for (let i = 0; i < keys.length - APP_MAX; i++) await c.delete(keys[i])
  } catch (_) {}
}

async function serve(e, name) {
  const hit = await caches.match(e.request.url, { ignoreVary: true, ignoreSearch: false })
  if (hit) return hit
  const res = await fetch(e.request)
  if (good(res)) e.waitUntil(store(name, e.request.url, res.clone()).catch(() => {}))
  return res
}

self.addEventListener('fetch', e => {
  const r = e.request
  if (r.method !== 'GET') return
  const u = r.url
  if (isLib(u)) e.respondWith(serve(e, LIB))
  else if (isTile(u)) e.respondWith(serve(e, SEEN))
  else if (isApp(u)) e.respondWith(serve(e, APP))
})

// Background download asked by the page: { t: 'warm', key, urls }, or base and rows (level, row, first and last picture) for
// a country, because the addresses of 200,000 pictures are too much to send again and again. A browser ends a service worker that is busy for 5 minutes, so a
// download stops by itself before that. The page asks every minute what is left ({ t: 'left', keys }) and sends that once more.
const AT_ONCE = 4 * 60_000
const REST = 10 * 60_000 // so long nothing is asked again after a lost connection, or with no room left
const done = new Set()
const running = new Set()
const resting = new Map() // key -> when it stopped for one of these reasons
const at = new Map() // key -> how many of its pictures were gone through
const rests = key => Date.now() - (resting.get(key) ?? -REST) < REST
// The whole-Earth sets are big: one at a time, so they never take the connection away from the pages of the app.
let bigOnes = Promise.resolve()
const cacheOf = (key, lib) => (lib ? LIB : key.startsWith('close-') ? CLOSE : KEEP)
const addresses = ({ urls, base, rows }) =>
  urls ||
  rows.flatMap(([z, y, from, to]) =>
    Array.from({ length: to - from + 1 }, (_, i) => `${base}${z}/${y}/${from + i}.jpeg`),
  )
function ask(key, pictures, lib) {
  if (done.has(key) || running.has(key)) return Promise.resolve()
  running.add(key)
  known(key, lib).catch(() => {}) // it may wait long for its turn: say now how far it was
  const until = Date.now() + AT_ONCE // for those that wait for their turn too
  const go = () =>
    warm(key, pictures, lib, until)
      .catch(() => {})
      .finally(() => running.delete(key))
  return /^(world|detail|night|close)/.test(key) ? (bigOnes = bigOnes.then(go)) : go()
}
// room left: under the 8 GB limit and under 80% of what this browser allows
async function room() {
  try {
    const e = await navigator.storage.estimate()
    return (e.usage || 0) < Math.min(LIMIT, (e.quota || LIMIT) * 0.8)
  } catch (_) {
    return true
  }
}
const markOf = key => 'https://bykmap.local/done/' + key
const noteOf = key => 'https://bykmap.local/at/' + key
/** What an earlier start of this service worker wrote down about a set */
async function known(key, lib) {
  const c = await caches.open(cacheOf(key, lib))
  if (await c.match(markOf(key))) return done.add(key)
  const kept = await c.match(noteOf(key))
  const n = kept ? Number(await kept.text()) || 0 : 0
  if (!at.has(key)) at.set(key, n)
}
async function warm(key, pictures, lib, until) {
  if (Date.now() >= until) return // its turn came too late: the page asks again
  const name = cacheOf(key, lib)
  const c = await caches.open(name)
  const mark = markOf(key)
  if (await c.match(mark)) {
    done.add(key)
    return
  }
  const urls = addresses(pictures)
  // the browser stops a service worker now and then: go on from the last note, not from the first picture
  const note = noteOf(key)
  const kept = await c.match(note)
  let i = Math.max(0, (kept ? Number(await kept.text()) || 0 : 0) - 8),
    fails = 0,
    full = !(await room())
  const work = async () => {
    while (i < urls.length && fails < 40 && !full && Date.now() < until) {
      const n = i++
      const u = urls[n]
      at.set(key, n)
      if (n && n % 500 === 0) {
        if (!fails) await c.put(note, new Response(String(n)))
        full = !(await room())
      }
      if (navigator.connection && navigator.connection.saveData) full = true
      if (full) return
      if (await caches.match(u, { ignoreVary: true })) continue
      try {
        const res = await fetch(u, { mode: 'cors', credentials: 'omit', priority: 'low' })
        if (good(res)) await store(name, u, res)
        else if (res.status !== 404) fails++
      } catch (_) {
        fails++
      }
    }
  }
  await Promise.all([work(), work(), work(), work()])
  if (i >= urls.length && fails < 40 && !full) {
    await c.put(mark, new Response('1'))
    done.add(key)
  } else {
    if (!fails) await c.put(note, new Response(String(i)))
    if (fails >= 40 || full) resting.set(key, Date.now())
  }
}
self.addEventListener('message', e => {
  const d = e.data || {}
  if (d.t === 'warm' && (Array.isArray(d.urls) || Array.isArray(d.rows))) e.waitUntil(ask(String(d.key), d, !!d.lib))
  if (d.t === 'left' && Array.isArray(d.keys) && e.source)
    e.source.postMessage({
      t: 'left',
      done: d.keys.filter(k => done.has(k)),
      again: d.keys.filter(k => !done.has(k) && !running.has(k) && !rests(k)),
      rests: d.keys.filter(k => !done.has(k) && !running.has(k) && rests(k)),
      at: Object.fromEntries(d.keys.map(k => [k, at.get(k) || 0])),
    })
})
