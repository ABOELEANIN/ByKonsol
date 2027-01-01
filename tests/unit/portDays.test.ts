import { describe, expect, it } from 'vitest'
import type { Ship } from '@/features/my-map/lib/mapLib'
import { inKpi } from '@/features/my-map/lib/mapFilter'
import {
  clocksOf,
  clockText,
  demurrageOf,
  detentionOf,
  storageOf,
  urgentClocks,
  type Port,
  type PortBox,
} from '@/features/my-map/lib/portDays'
import { newContract, toForm, toSave, type Contract } from '@/features/contracts/lib/contract'
import { choicesFor, portDaysForm, portDaysToSave } from '@/features/shipments/lib/portDays'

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

describe('prices of a contract', () => {
  const steps = [
    { from: 8, price: 20 },
    { from: 11, price: 40 },
  ]
  const at17 = (more: Partial<Port>) => demurrageOf(ship({ at: ago(12), free: 7, steps, cur: 'USD', ...more }), NOW)
  it('every day costs the price of its period, for every container', () =>
    expect(at17({ units: 2, src: 'Test Line 7' })).toMatchObject({ over: 5, cost: 280, source: 'Test Line 7' }))
  it('gives no cost while the number of containers is not known', () => expect(at17({ units: null })?.cost).toBeNull())
  it('a price typed on the shipment wins', () => expect(at17({ units: 2, day: 10 })?.cost).toBe(50))
  it('more free days typed on the shipment make fewer charged days', () =>
    expect(at17({ units: 1, free: 10 })).toMatchObject({ over: 2, cost: 80 }))
})

describe('containers with dates of their own', () => {
  const at = (boxes: Port['boxes']) => demurrageOf(ship({ at: ago(12), back: ago(0), free: 5, day: 100, boxes }), NOW)
  it('cost what the containers cost together, not the last return for all of them', () =>
    expect(at({ over: 7, running: false, cost: 1000, cur: 'EGP' })).toMatchObject({
      ...{ over: 7, cost: 1000, currency: 'EGP', running: false },
    }))
  it('have no price while one of them is unknown', () =>
    expect(at({ over: null, running: true, cost: null, cur: null })).toMatchObject({
      ...{ over: 0, cost: null, currency: '', running: true },
    }))
})

describe('demurrage and detention of an import share the free days', () => {
  const of = (more: Partial<Port>, rest: Partial<Ship> = {}) => {
    const s = { ...ship({ at: ago(20), free: 14, day: 50, ...more }), ...rest } as Ship
    const [d, a] = [demurrageOf(s, NOW), detentionOf(s, NOW)]
    return [d?.over, d?.cost, d?.running, a && [a.free, a.over, a.cost, a.running]]
  }
  it('in the port all of it is demurrage', () => expect(of({})).toEqual([6, 300, true, null]))
  it('after 5 days in the port detention has 9 free days left', () =>
    expect(of({ out: ago(15) })).toEqual([0, 0, false, [9, 6, 300, true]]))
  it('after 16 days in the port it has none left', () =>
    expect(of({ out: ago(4), back: ago(1) })).toEqual([2, 100, false, [0, 3, 150, false]]))
  it('a dearer period goes on in detention', () => {
    const steps = [
      { from: 15, price: 50 },
      { from: 18, price: 90 },
    ]
    expect(of({ day: null, steps, units: 1, out: ago(4) })).toEqual([2, 100, false, [0, 4, 320, true]])
  })
  it('containers with days of their own are split by the database', () => {
    const boxes = {
      over: 6,
      running: true,
      cost: 500,
      cur: 'USD',
      gone: true,
      port_over: 2,
      away_over: 4,
      port_cost: 200,
    }
    expect(of({ out: ago(4), boxes })).toEqual([2, 200, false, [null, 4, 300, true]])
  })
  it('containers with only a day out of the port of their own', () => {
    const each = [ago(9), ago(4)].map(out => ({ no: 'A', at: ago(20), ends: ago(6), back: null, out }))
    expect(of({ each })).toEqual([2, 100, false, [0, 4, 200, true]])
  })
  it('an export has detention only', () =>
    expect(of({ at: ago(6), since: ago(20), out: ago(4), back: ago(4) }, { direction: 'EXPORT' })).toEqual([
      ...[undefined, undefined, undefined],
      [14, 2, 100, false],
    ]))
})

describe('the timers of each container', () => {
  const box = (more: Partial<PortBox> = {}): PortBox => ({
    ...{ no: 'TESTU0000011', size: 'CNDYGP-40HC', at: ago(10), ends: ago(-4), back: null, out: null },
    ...more,
  })
  const each = (...boxes: PortBox[]) => ship({ at: ago(10), store_free: 3, each: boxes })
  it('demurrage counts down, storage counts up', () => {
    const at = (now: number) => clocksOf(each(box()), now)[0]
    expect([at(NOW).demurrage?.ms, at(NOW).stored?.ms]).toEqual([4 * DAY, 10 * DAY])
    expect([at(NOW + 1000).demurrage?.ms, at(NOW + 1000).stored?.ms]).toEqual([4 * DAY - 1000, 10 * DAY + 1000])
  })
  it('after the free days the time over them counts up', () =>
    expect(clocksOf(each(box({ ends: ago(2) })), NOW)[0].demurrage).toMatchObject({
      ...{ ms: 2 * DAY, running: true, words: 'in demurrage' },
    }))
  it('stop when the container left and came back, each on its own', () => {
    const s = each(box({ out: ago(8), back: ago(1), over: 2 }), box({ no: 'TESTU0000022' }))
    const [a, b] = clocksOf(s, NOW)
    expect([a.demurrage, a.detention, a.stored]).toMatchObject([
      { running: false, days: null },
      { running: false, days: 2 },
      { running: false, days: 2 },
    ])
    expect([b.demurrage?.running, b.stored?.running]).toEqual([true, true])
  })
  it('an import that left the port counts detention, with the free days that are left', () => {
    const one = (more: Partial<PortBox>) => clocksOf(each(box(more)), NOW)[0]
    const away = one({ out: ago(8) })
    expect(away.demurrage).toMatchObject({ running: false, words: 'Left the port in the free days' })
    expect(away.detention).toMatchObject({ running: true, ms: 4 * DAY, words: 'until detention' })
    // two days over in the port, then three outside it
    const over = one({ ends: ago(5), out: ago(3) })
    expect([over.demurrage?.days, over.detention?.ms, over.detention?.words]).toEqual([2, 3 * DAY, 'in detention'])
    const back = one({ ends: ago(5), out: ago(3), back: ago(1) })
    expect([back.demurrage?.days, back.detention?.days]).toEqual([2, 2])
    expect(one({}).detention).toBeNull()
  })
  it('the list and the count of free days ending follow detention after the port', () => {
    const s = each(box({ ends: ago(2), out: ago(5) }))
    expect(urgentClocks(s, NOW).map(c => c.words)).toEqual(['in detention'])
    expect(inKpi(s, 'FREE_DAYS', NOW)).toBe(true)
  })
  it('an export has detention instead of demurrage, until it is loaded', () => {
    const since = ago(10)
    const s = { ...each(box({ since, out: ago(2), back: ago(2) })), direction: 'EXPORT' } as Ship
    expect(clocksOf(s, NOW)[0]).toMatchObject({ demurrage: null, detention: { words: 'Loaded in the free days' } })
    const open = (more: Partial<PortBox>) => ({ ...each(box(more)), direction: 'EXPORT' }) as Ship
    const words = (more: Partial<PortBox>) => urgentClocks(open(more), NOW).map(c => c.words)
    expect(words({ since })).toEqual(['in storage', 'until detention'])
    // picked up, not in the port yet; or in the port, and nobody wrote down when the empty one was picked up
    expect(words({ since, at: null })).toEqual(['until detention'])
    expect(words({})).toEqual(['in storage'])
  })
  it('the list shows the container with the least time left, or the most time over', () => {
    const first = (...ends: number[]) => urgentClocks(each(...ends.map(n => box({ ends: ago(n) }))), NOW)[1].ms / DAY
    expect([first(-4, -2), first(-4, 1, 3), first(1, -1)]).toEqual([2, 3, 1])
  })
  it('demurrage is for OFCL only, storage for every load', () => {
    const of = (load: string) => clocksOf({ ...each(box()), load } as Ship, NOW)[0]
    expect([of('OFCL').demurrage !== null, of('OLCL').demurrage, of('OCNS').demurrage]).toEqual([true, null, null])
    expect(of('OLCL').stored?.running).toBe(true)
  })
  it('without a list of containers the days of the shipment count for each number', () => {
    const s = { ...ship({ at: ago(4), free: 14 }), containers: ['A', 'B'] } as Ship
    expect(clocksOf(s, NOW).map(b => [b.no, b.demurrage?.ms])).toEqual([
      ['A', 10 * DAY],
      ['B', 10 * DAY],
    ])
  })
  it('is written with days, hours, minutes and seconds', () =>
    expect([clockText(9 * DAY + 15_153_000), clockText(61_000)]).toEqual(['9 d 04:12:33', '00:01:01']))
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

describe('the boxes of a contract', () => {
  it('leaves out an empty price and tells a half one', () => {
    const f = { ...newContract(), party_name: 'Test Line' }
    expect(toSave(f).data?.lines).toEqual([])
    f.lines[0].free = '7'
    expect(toSave(f).data?.lines[0].steps).toEqual([])
    f.lines[0].steps = [{ from: '8', price: '' }]
    expect(toSave(f).problem).toContain('both')
  })
  it('keeps what is saved', () => {
    const line = { svc: 'DDEM', port: null, size: '40', basis: 'CONTAINER', free: 7, steps: [{ from: 8, price: 20 }] }
    const c = { id: 'a', tenant_id: null, party_name: 'Test Line', contract_no: null, lines: [line] } as Contract
    expect(toForm(c)).toMatchObject({
      published: true,
      lines: [{ port: '', free: '7', steps: [{ from: '8', price: '20' }] }],
    })
    expect(choicesFor([c], 'DDEM')).toEqual([{ value: 'a', label: 'Test Line' }])
    expect(choicesFor([c], 'DSTG')).toEqual([])
  })
})
