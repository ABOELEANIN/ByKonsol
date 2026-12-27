// Which close-up pictures (levels 9 to 12) lie in the countries that a computer downloads: writes src/infra/cache/closeUps.json.
// Only needed when a country is added. The borders are Natural Earth 1:10m (public domain):
//   npm pack world-atlas@2.0.2 && tar xf world-atlas-2.0.2.tgz && node scripts/map-close-ups.mjs package/countries-10m.json
import { readFileSync, writeFileSync } from 'node:fs'

// country -> its numbers in ISO 3166-1; Hong Kong and Macao have their own shapes there. Small ones first: ready first.
const COUNTRIES = {
  AE: ['784'],
  JO: ['400'],
  IT: ['380'],
  SA: ['682'],
  TR: ['792'],
  IN: ['356'],
  CN: ['156', '344', '446'],
}
const FROM = 9,
  TO = 12

const topo = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const { scale, translate } = topo.transform
const arcs = topo.arcs.map(arc => {
  let x = 0,
    y = 0
  return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]])
})
/** a ring in tiles of the closest level */
const N = 1 << TO
const toTile = ([lon, lat]) => [
  ((lon + 180) / 360) * N,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N,
]
const ringOf = ids => ids.flatMap(i => (i < 0 ? arcs[~i].slice().reverse() : arcs[i])).map(toTile)

/** row -> [first, last] of the pictures that a country touches: those under its border, and those between */
function rowsOf(rings) {
  const rows = new Map()
  const add = (y, a, b) => rows.set(y, [...(rows.get(y) ?? []), [Math.floor(a), Math.floor(b)]])
  const crossings = new Map() // through the middle of a row
  for (const ring of rings)
    ring.forEach((p, i) => {
      const [[x1, y1], [x2, y2]] = [p, ring[(i + 1) % ring.length]].sort((a, b) => a[1] - b[1])
      const at = y => (y2 === y1 ? x1 : x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
      for (let y = Math.floor(y1); y <= Math.floor(y2); y++) {
        const ends = y2 === y1 ? [x1, x2] : [at(Math.max(y, y1)), at(Math.min(y + 1, y2))]
        add(y, Math.min(...ends), Math.max(...ends))
        if (y1 > y + 0.5 !== y2 > y + 0.5) crossings.set(y, [...(crossings.get(y) ?? []), at(y + 0.5)])
      }
    })
  for (const [y, xs] of crossings) {
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) add(y, xs[i], xs[i + 1])
  }
  return rows
}
function merged(ranges) {
  const out = []
  for (const [a, b] of ranges.toSorted((p, q) => p[0] - q[0])) {
    const last = out.at(-1)
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}
const less = rows => {
  const out = new Map()
  for (const [y, ranges] of rows)
    out.set(y >> 1, [...(out.get(y >> 1) ?? []), ...ranges.map(([a, b]) => [a >> 1, b >> 1])])
  return out
}

const result = {}
for (const [code, ids] of Object.entries(COUNTRIES)) {
  const shapes = topo.objects.countries.geometries.filter(g => ids.includes(String(g.id)))
  if (shapes.length < ids.length) throw new Error(`${code}: not every shape was found`)
  const rings = shapes.flatMap(g => (g.type === 'Polygon' ? [g.arcs] : g.arcs)).flatMap(p => p.map(ringOf))
  const levels = []
  for (let z = TO, rows = rowsOf(rings); z >= FROM; z--, rows = less(rows))
    levels.unshift(
      [...rows]
        .sort(([a], [b]) => a - b)
        .flatMap(([y, ranges]) => merged(ranges).map(([a, b]) => `${z}/${y}/${a}-${b}`)),
    )
  result[code] = levels.flat().join(' ')
  const span = r =>
    r
      .split('/')[2]
      .split('-')
      .reduce((a, b) => b - a)
  const count = l => l.reduce((n, r) => n + 1 + span(r), 0)
  console.log(code, levels.map(count).join(' '), levels.flat().length, 'rows')
}
writeFileSync(new URL('../src/infra/cache/closeUps.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
