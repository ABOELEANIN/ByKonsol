// Makes public/map/sea.bin: where the sea is, one bit for each half degree (720 x 360, first row at the North Pole).
// My MAP uses it to draw an estimated sea route between any two ports (src/features/my-map/lib/seaRoute.ts).
// Run once, when the coastline or the list of straits changes:
//   npm i --prefix /tmp/sea world-atlas@2 topojson-client && node scripts/sea-mask.mjs /tmp/sea/node_modules
// The coastline is Natural Earth 1:50m (public domain), from the world-atlas package (ISC).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const W = 720
const H = 360
const lib = resolve(process.argv[2] || 'node_modules')
const { feature } = createRequire(lib + '/')('topojson-client')
const topo = JSON.parse(readFileSync(lib + '/world-atlas/land-50m.json', 'utf8'))
const shapes = feature(topo, topo.objects.land).features.flatMap(f =>
  f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
)

/** Land cells by the even-odd rule, one row of cell centres at a time. */
const sea = new Uint8Array(W * H).fill(1)
for (let y = 0; y < H; y++) {
  const lat = 90 - (y + 0.5) / 2
  for (const rings of shapes) {
    const cuts = []
    for (const r of rings)
      for (let i = 1; i < r.length; i++) {
        const [x1, y1] = r[i - 1]
        const [x2, y2] = r[i]
        if (y1 > lat !== y2 > lat) cuts.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1))
      }
    cuts.sort((a, b) => a - b)
    for (let i = 0; i + 1 < cuts.length; i += 2)
      for (let x = Math.ceil((cuts[i] + 180) * 2 - 0.5); x <= (cuts[i + 1] + 180) * 2 - 0.5; x++)
        if (x >= 0 && x < W) sea[y * W + x] = 0
  }
}

/** Canals and straits narrower than a cell, as [longitude, latitude] lines. */
const OPEN = [
  [
    [32.3, 31.6],
    [32.3, 30.4],
    [32.6, 29.8],
    [33.2, 28.6],
    [34.2, 27.4],
  ], // Suez
  [
    [-79.9, 9.7],
    [-79.6, 8.9],
    [-79.4, 8.2],
  ], // Panama
  [
    [-7, 35.9],
    [-5.6, 35.9],
    [-4.5, 36.0],
  ], // Gibraltar
  [
    [25.4, 39.8],
    [26.3, 40.1],
    [27.2, 40.6],
    [28.6, 40.8],
    [29.0, 41.1],
    [29.3, 41.6],
  ], // Dardanelles, Bosporus
  [
    [42.4, 14.2],
    [43.3, 12.6],
    [44.5, 11.9],
  ], // Bab el Mandeb
  [
    [54.5, 26.0],
    [56.4, 26.5],
    [57.0, 25.4],
  ], // Hormuz
  [
    [98.5, 5.7],
    [100.8, 3.0],
    [102.2, 2.0],
    [103.6, 1.2],
    [104.6, 1.4],
    [105.4, 2.6],
  ], // Malacca, Singapore
  [
    [0.3, 50.4],
    [1.5, 51.0],
    [2.6, 51.6],
  ], // Dover
  [
    [10.8, 57.9],
    [11.3, 56.8],
    [10.9, 55.4],
    [11.3, 54.5],
    [13.2, 54.6],
  ], // Danish straits
  [
    [105.8, -5.2],
    [105.2, -6.4],
  ], // Sunda
  [
    [115.7, -7.6],
    [115.8, -9.0],
  ], // Lombok
  [
    [121.5, 38.4],
    [120.5, 38.6],
  ], // Bohai
  [
    [36.4, 45.6],
    [36.6, 45.0],
  ], // Kerch
  [
    [12.0, 44.9],
    [13.4, 44.4],
  ], // north Adriatic
  [
    [15.4, 38.4],
    [15.7, 37.8],
  ], // Messina
  [
    [34.95, 29.5],
    [34.7, 28.6],
    [34.5, 27.7],
  ], // Aqaba
  [
    [-73.5, 45.5],
    [-71.2, 46.9],
    [-69.2, 48.2],
    [-66.2, 49.6],
  ], // Saint Lawrence
]
/** Water no merchant ship uses: the ice of both poles, and lakes the coastline leaves open. */
const shut = (lon, lat) => lat < -60 || lat > 74 || (lat > 66.5 && lon < -58) || (lat > 65.5 && lon > 45)

for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) if (shut((x + 0.5) / 2 - 180, 90 - (y + 0.5) / 2)) sea[y * W + x] = 0
for (const line of OPEN)
  for (let i = 1; i < line.length; i++)
    for (let k = 0; k <= 40; k++) {
      const lon = line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / 40
      const lat = line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / 40
      sea[Math.floor((90 - lat) * 2) * W + Math.floor((lon + 180) * 2)] = 1
    }

const out = new Uint8Array((W * H) / 8)
sea.forEach((s, i) => {
  if (s) out[i >> 3] |= 1 << (i & 7)
})
mkdirSync('public/map', { recursive: true })
writeFileSync('public/map/sea.bin', out)
console.log(`public/map/sea.bin: ${out.length} bytes, ${sea.reduce((a, b) => a + b, 0)} of ${W * H} cells are sea`)
