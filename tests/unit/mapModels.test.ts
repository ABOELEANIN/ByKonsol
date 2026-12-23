// The ships, planes, trucks and places of My MAP: a model that cannot be drawn shows nothing, without an error.
import * as T from 'three'
import { describe, expect, it } from 'vitest'
import { merge, part, shade, type Model } from '@/features/my-map/lib/world3d-parts'
import { MKS, placeKit, planeKit, shipKit, truckKit, vesselType } from '@/features/my-map/lib/world3d-models'

/** The box around a whole model */
function boxOf(model: Model) {
  const box = new T.Box3()
  for (const k of MKS) {
    const g = model[k]
    if (g) box.union(new T.Box3().setFromBufferAttribute(g.attributes.position as T.BufferAttribute))
  }
  return box
}
/** Every number can be drawn, each corner has a side to the light and a colour from 0 to 1 */
function drawable(model: Model) {
  const made = MKS.filter(k => model[k])
  expect(made).toContain('paint')
  for (const k of made) {
    const { position, normal, color } = model[k]!.attributes
    expect(position.count).toBeGreaterThan(0)
    expect(position.count % 3).toBe(0)
    expect([normal.count, color.count]).toEqual([position.count, position.count])
    expect([...position.array, ...normal.array].every(Number.isFinite)).toBe(true)
    expect([...color.array].every(c => c >= 0 && c <= 1)).toBe(true)
  }
}

describe('ships', () => {
  it.each(['CONTAINER', 'BULK', 'TANKER', 'RORO'])('%s: longer than wide, with its cargo on board', type => {
    for (const seed of [0, 1, 2, 3]) {
      const ship = shipKit(T, seed, type)
      drawable(ship)
      const { min, max } = boxOf(ship)
      expect(max.z - min.z).toBeGreaterThan(2 * (max.x - min.x))
      expect(min.y).toBeLessThanOrEqual(0) // it lies in the water, not over it
      for (const [x, y, z] of ship.slots ?? []) {
        expect(x).toBeGreaterThanOrEqual(min.x)
        expect(x).toBeLessThanOrEqual(max.x)
        expect(z).toBeGreaterThanOrEqual(min.z)
        expect(z).toBeLessThanOrEqual(max.z)
        expect(y).toBeGreaterThan(0)
      }
    }
  })
  it('a container ship has places for containers, and one ship looks the same each time', () => {
    expect(shipKit(T, 5, 'CONTAINER').slots?.length).toBeGreaterThan(0)
    const [a, b] = [shipKit(T, 5), shipKit(T, 5)]
    expect([...a.paint!.attributes.position.array]).toEqual([...b.paint!.attributes.position.array])
  })
  it.each([
    ['Oil/Chemical Tanker', 'TANKER'],
    ['LNG carrier', 'TANKER'],
    ['Ro-Ro Cargo', 'RORO'],
    ['Vehicles Carrier', 'RORO'],
    ['Bulk Carrier', 'BULK'],
    ['General Cargo Ship', 'BULK'],
    ['Container Ship', 'CONTAINER'],
    [null, 'CONTAINER'],
  ])('%s is a %s', (text, type) => expect(vesselType(text)).toBe(type))
})

it('a plane is as wide as its wings, a truck stands on the road', () => {
  const [plane, truck] = [planeKit(T), truckKit(T)]
  drawable(plane)
  drawable(truck)
  const wide = boxOf(plane).getSize(new T.Vector3())
  expect(wide.x).toBeGreaterThan(wide.y)
  expect(boxOf(truck).min.y).toBeGreaterThan(-0.05)
  expect(boxOf(truck).max.y).toBeGreaterThan(0)
})

it.each(['PORT', 'AIRPORT', 'CUSTOMS', 'CUSTOMS_X', 'FACTORY', 'OFFICE', 'WAREHOUSE', 'something new'])(
  'the place %s stands on the ground',
  kind => {
    const place = placeKit(T, kind)
    drawable(place)
    expect(boxOf(place).min.y).toBeGreaterThan(-0.1)
    expect(boxOf(place).max.y).toBeGreaterThan(0.1)
  },
)

it('parts become one shape that keeps their colours', () => {
  const red = part(T, new T.BoxGeometry(1, 1, 1), '#ff0000')
  const blue = part(T, new T.BoxGeometry(1, 1, 1), '#0000ff', new T.Matrix4().makeTranslation(5, 0, 0))
  const both = merge(T, [red, blue])
  const { color, position } = both.attributes
  expect(position.count).toBe(72)
  expect([color.getX(0), color.getZ(0), color.getX(71), color.getZ(71)]).toEqual([1, 0, 0, 1])
  expect(position.getX(71)).toBeGreaterThan(4)
})

it('a shade stays a colour', () => {
  expect(shade('#808080', 0.5)).toBe('#404040')
  expect(shade('#ff8000', 2)).toBe('#ffff00')
  expect(shade('#010203', 0)).toBe('#000000')
})
