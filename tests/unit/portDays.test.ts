import { describe, expect, it } from 'vitest'
import type { Ship } from '@/features/my-map/lib/mapLib'
import { inKpi } from '@/features/my-map/lib/mapFilter'
import { demurrageOf, storageOf, type Port } from '@/features/my-map/lib/portDays'
import { portDaysForm, portDaysToSave } from '@/features/shipments/lib/portDays'

const NOW = Date.parse('2026-06-20T12:00:00Z')
const DAY = 86_400_000
const ago = (n: number) => new Date(NOW - n * DAY).toISOString()
const ship = (port: Partial<Port> | null, mode = 'SEA') =>
  ({ mode, port: port && { at: null, out: null, back: null, ...port } }) as Ship

describe('free days of a container count down', () => {
  it('shows the time left', () =>
    expect(demurrageOf(ship({ at: ago(4), free: 14, day: 90, cur: 'USD' }), NOW)).toMatchObject({
      left: 10 * DAY,
      over: 0,
      cost: 0,
      running: true,
    }))
  it('then the days over, with their cost', () =>
    expect(demurrageOf(ship({ at: ago(16.5), free: 14, day: 90, cur: 'USD' }), NOW)).toMatchObject({
      over: 3,
      cost: 270,
      currency: 'USD',
    }))
  it('stops when the empty container is back', () =>
    expect(demurrageOf(ship({ at: ago(40), back: ago(24), free: 14, day: 10 }), NOW)).toMatchObject({
      over: 2,
      cost: 20,
      running: false,
    }))
  it('has no cost without a price, and no days over without free days', () => {
    expect(demurrageOf(ship({ at: ago(20), free: 14 }), NOW)?.cost).toBeNull()
    expect(demurrageOf(ship({ at: ago(20), day: 90 }), NOW)).toMatchObject({ free: null, over: 0 })
  })
  it.each([
    ['not arrived', ship({ free: 14 })],
    ['arrival in the future', ship({ at: ago(-2), free: 14 })],
    ['by air', ship({ at: ago(2), free: 14 }, 'AIR')],
    ['no import', ship(null)],
  ])('does not count: %s', (_, s) => expect(demurrageOf(s, NOW)).toBeNull())
})

describe('storage counts up', () => {
  it('counts every day begun and charges those after the free ones', () =>
    expect(
      storageOf(ship({ at: ago(7.2), store_free: 5, store_day: 100, store_cur: 'EGP' }, 'AIR'), NOW),
    ).toMatchObject({ days: 8, over: 3, cost: 300, currency: 'EGP', running: true }))
  it('stops when the goods left the port', () =>
    expect(storageOf(ship({ at: ago(9), out: ago(5), store_free: 5 }), NOW)).toMatchObject({
      days: 4,
      over: 0,
      running: false,
    }))
  it('gives no cost while the free storage days are not known', () =>
    expect(storageOf(ship({ at: ago(9), store_day: 100 }), NOW)).toMatchObject({ days: 9, over: 0, cost: null }))
  it('has none by road', () => expect(storageOf(ship({ at: ago(3) }, 'LAND'), NOW)).toBeNull())
})

it('the two counts of My MAP', () => {
  const free = (port: Partial<Port>) => inKpi(ship(port), 'FREE_DAYS', NOW)
  expect(free({ at: ago(11), free: 14 })).toBe(true)
  expect(free({ at: ago(20), free: 14 })).toBe(true)
  expect(free({ at: ago(10), free: 14 })).toBe(false)
  expect(free({ at: ago(20), back: ago(1), free: 14 })).toBe(false)
  expect(free({ at: ago(20) })).toBe(false)
  expect(inKpi(ship({ at: ago(1) }), 'STORAGE', NOW)).toBe(true)
  expect(inKpi(ship({ at: ago(3), out: ago(1) }), 'STORAGE', NOW)).toBe(false)
})

it('the boxes keep what is saved', () => {
  const saved = {
    at: null,
    out: ago(1),
    back: null,
    free: 0,
    day: 12.5,
    cur: 'USD',
    store_free: null,
    store_day: null,
    store_cur: null,
  }
  const f = portDaysForm(saved)
  expect(f).toMatchObject({ free: '0', day: '12.5', cur: 'USD', store_free: '', back: '' })
  expect(portDaysToSave(f)).toMatchObject({ out: ago(1), back: '' })
})
