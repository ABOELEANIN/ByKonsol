// The countries of My MAP: border lines only between two countries, a name inside each country, shapes by ISO code.
import { describe, expect, it } from 'vitest'
import {
  countryData,
  countryName,
  pz,
  rnd,
  seedOf,
  type Topo,
  type TopoGeometry,
} from '@/features/my-map/lib/world3d-geo'

/** A world file whose arcs are written as places, one after the other; the file itself keeps the steps between them. */
const world = (arcs: number[][][], geometries: TopoGeometry[]): Topo => ({
  transform: { scale: [1, 1], translate: [0, 0] },
  arcs: arcs.map(arc => arc.map((p, i) => (i ? [p[0] - arc[i - 1][0], p[1] - arc[i - 1][1]] : p))),
  objects: { countries: { geometries } },
})
const country = (id: string | null, name: string, ...rings: number[][]): TopoGeometry => ({
  type: 'MultiPolygon',
  id,
  properties: { name },
  arcs: rings.map(r => [r]),
})
const label = (w: ReturnType<typeof countryData>, code: string) => w.labels.find(l => l.code === code)

describe('two neighbours', () => {
  // Egypt left and Israel right of the line from (10,0) to (10,10)
  const w = countryData(
    world(
      [
        [
          [10, 0],
          [10, 10],
        ],
        [
          [10, 10],
          [0, 10],
          [0, 0],
          [10, 0],
        ],
        [
          [10, 10],
          [14, 10],
          [14, 0],
          [10, 0],
        ],
        [
          [40, 0],
          [45, 0],
          [45, 5],
          [40, 0],
        ],
      ],
      [country('818', 'Egypt', [0, 1]), country('376', 'Israel', [0, 2]), country('999', 'Nowhere', [3])],
    ),
  )
  it('share one border line; a coast is none', () => {
    expect(w.borders).toEqual([
      [
        [10, 0],
        [10, 10],
      ],
    ])
  })
  it('have their names in their middle, the larger first, and an unknown number has none', () => {
    expect(w.labels.map(l => l.code)).toEqual(['EG', 'IL'])
    expect(label(w, 'EG')?.x).toBeCloseTo(5)
    expect(label(w, 'IL')?.x).toBeCloseTo(12)
    expect(label(w, 'EG')?.z).toBeLessThan(0) // north is up
    expect(Object.keys(w.shapes).sort()).toEqual(['EG', 'IL'])
  })
})

it('an area without a number of its own belongs to its country, without a border line', () => {
  const box = (x: number) => [
    [x, 0],
    [x + 5, 0],
    [x + 5, 5],
    [x, 5],
    [x, 0],
  ]
  const w = countryData(
    world(
      [box(0), box(20)],
      [
        country('706', 'Somalia', [0]),
        country(null, 'Somaliland', [1]),
        country(null, 'Kosovo', [~0]),
        country(null, 'Atlantis', [1]),
      ],
    ),
  )
  expect(w.shapes.SO).toHaveLength(2)
  expect(w.shapes.XK[0]).toEqual(box(0).reverse()) // a negative number is the same line, backwards
  expect(label(w, 'SO')?.en).toBe('Somalia')
  expect(Object.keys(w.shapes)).toHaveLength(2)
})

it('the name stays on land when the middle of a bent country is water', () => {
  // a U: the middle of its surface lies in the gap between the two arms
  const u = [
    [0, 0],
    [30, 0],
    [30, 30],
    [28, 30],
    [28, 2],
    [2, 2],
    [2, 30],
    [0, 30],
    [0, 0],
  ]
  const at = label(countryData(world([u], [country('300', 'Greece', [0])])), 'GR')!
  expect((at.x > 0 && at.x < 2) || (at.x > 28 && at.x < 30)).toBe(true)
})

it('a country over the date line has its name there, not on the other side of the world', () => {
  const fiji = [
    [176, -18],
    [-178, -18],
    [-178, -15],
    [176, -15],
    [176, -18],
  ]
  const at = label(countryData(world([fiji], [country('242', 'Fiji', [0])])), 'FJ')!
  expect(Math.abs(at.x)).toBeGreaterThan(176)
  expect(Math.abs(at.x)).toBeLessThanOrEqual(181)
})

it('a line without a surface gets no name', () => {
  const line = [
    [0, 0],
    [5, 5],
    [0, 0],
  ]
  expect(countryData(world([line], [country('818', 'Egypt', [0])])).labels).toEqual([])
})

it('names come in the language of the page, else as on the map', () => {
  expect(countryName('EG', 'Egypt', 'fr')).toBe('Égypte')
  expect(countryName('EG', 'Egypt', 'ar')).toBe('مصر')
  expect(countryName('not a code', 'Somewhere', 'en')).toBe('Somewhere')
})

it('a place, a look and a chance number are the same each time', () => {
  expect(pz(0)).toBeCloseTo(0)
  expect(pz(90)).toBe(pz(89.9)) // the pole itself lies endlessly far away
  expect(seedOf('MV NILE')).toBe(seedOf('MV NILE'))
  expect(seedOf('MV NILE')).not.toBe(seedOf('MV DELTA'))
  const [a, b] = [rnd(7), rnd(7)]
  const row = [a(), a(), a()]
  expect([b(), b(), b()]).toEqual(row)
  expect(row.every(n => n >= 0 && n < 1)).toBe(true)
})
