import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { along, measured, straight, wayKey, withEstimates } from '@/features/my-map/lib/estimate'
import { tripOf, type MapData, type Ship } from '@/features/my-map/lib/mapLib'
import { km, SeaMap, type Point } from '@/features/my-map/lib/seaRoute'
import { placeNote } from '@/features/my-map/lib/shipCard'
import {
  formOf,
  kindOf,
  lacking,
  nameOfDetail,
  toSave,
  type DetailKey,
  type Fields,
} from '@/features/shipments/lib/journey'

const sea = new SeaMap(new Uint8Array(readFileSync('public/map/sea.bin')))
const SHANGHAI: Point = [31.2, 121.33],
  ALEXANDRIA: Point = [31.18, 29.92],
  ROTTERDAM: Point = [51.95, 4.14],
  LOS_ANGELES: Point = [33.74, -118.26]
const length = (w: Point[]) => measured(w)[w.length - 1][2]
const near = (w: Point[], p: Point, d: number) => {
  const way = measured(w)
  return Array.from({ length: 400 }, (_, i) => along(way, i / 399)).some(x => km([x.lat, x.lon], p) < d)
}

describe('sea routes', () => {
  it('go through Suez, not over land', () => {
    const way = sea.route(SHANGHAI, ALEXANDRIA)!
    expect(length(way)).toBeGreaterThan(12500)
    expect(length(way)).toBeLessThan(14500)
    expect(near(way, [30.0, 32.55], 120)).toBe(true)
    expect(near(way, [1.2, 103.8], 200)).toBe(true)
  })
  it('go round Spain and across the Pacific', () => {
    expect(near(sea.route(ROTTERDAM, ALEXANDRIA)!, [35.95, -5.6], 120)).toBe(true)
    expect(length(sea.route(SHANGHAI, LOS_ANGELES)!)).toBeLessThan(12500)
  })
  it('do not exist to a lake or an inland place', () => {
    expect(sea.route(ALEXANDRIA, [40.37, 49.85])).toBeNull()
    expect(sea.route([-15, 25], ALEXANDRIA)).toBeNull()
  })
})

const DAY = 864e5
const T = Date.parse('2026-12-23T12:00:00Z')
const at = (d: number) => new Date(T + d * DAY).toISOString()
const ship = (o: Partial<Ship>) =>
  ({
    id: 's',
    reference: 'SHP-1',
    mode: 'SEA',
    status: 'IN_TRANSIT',
    carrier_key: 'EST-1',
    carrier_kind: 'VESSEL',
    carrier_name: 'Test Star',
    origin_code: 'CNSHA',
    dest_code: 'EGALY',
    ends: [...SHANGHAI, ...ALEXANDRIA],
    etd: at(-10),
    eta: at(10),
    ...o,
  }) as Ship
const way = measured(sea.route(SHANGHAI, ALEXANDRIA)!)
const shown = (list: Ship[], t = T) =>
  withEstimates({ shipments: list, carriers: [] } as unknown as MapData, { [wayKey(list[0])]: way }, t)

it('shipments on one truck show the largest of the trucks they name', () => {
  const truck = (...codes: (string | null)[]) =>
    shown(codes.map((code, i) => ship({ id: `t${i}`, truck: code }))).carriers[0].vessel_type
  expect(truck('PUEGDB-SC42')).toBe('PUEGDB-SC42')
  expect(truck('PUEGDB-SC42', 'TRGCDV-AX03', null, 'RTEGJM-DY42')).toBe('TRGCDV-AX03')
  expect(truck(null)).toBeNull()
})

describe('estimated positions', () => {
  it('half of the time is half of the way', () => {
    const { carriers, shipments } = shown([ship({}), ship({ id: 's2' })])
    expect(carriers).toHaveLength(1)
    expect(carriers[0].progress).toBeCloseTo(0.5)
    expect(carriers[0]).toMatchObject({ estimated: true, is_sample: false, state: 'UNDERWAY' })
    expect(shipments.map(s => s.lat)).toEqual([carriers[0].lat, carriers[0].lat])
  })
  it('waits before the port until the arrival is recorded', () => {
    expect(shown([ship({ eta: at(-1) })]).carriers[0]).toMatchObject({ progress: 0.97, speed_kmh: 0 })
  })
  it('uses the usual speed when no arrival is known', () => {
    const c = shown([ship({ eta: null })]).carriers[0]
    expect(c.speed_kmh).toBe(30)
    expect(c.progress).toBeCloseTo((10 * 24 * 30) / way[way.length - 1][2])
  })
  it('the replay shows it at the port before it left, and under way before it arrived', () => {
    const before = shown([ship({})], T - 11 * DAY)
    expect(before.carriers).toEqual([])
    expect(before.shipments[0]).toMatchObject({ status: 'BOOKED', lat: SHANGHAI[0], place_code: 'CNSHA' })
    const arrived = ship({ status: 'ARRIVED', eta: at(-2) })
    expect(shown([arrived]).shipments[0].status).toBe('ARRIVED')
    expect(shown([arrived], T - 3 * DAY).shipments[0].status).toBe('IN_TRANSIT')
  })
  it('a truck stands at the border until the delivery, and never waits in a port', () => {
    const border = { cc: 'IL', name: 'Nizana', code: 'ILNZN' }
    const there = { place_code: 'EGAWJ', place_kind: 'CUSTOMS', lat: 30.9, lon: 34.4, border }
    const truck = ship({ mode: 'LAND', ...there })
    expect(shown([truck])).toMatchObject({ carriers: [], shipments: [{ place_code: 'EGAWJ', lat: 30.9 }] })
    expect(placeNote(truck, false)).toMatch(/^The truck is shown at the cross-border customs site/)
    expect(shown([truck], T - 11 * DAY).shipments[0]).toMatchObject({ status: 'BOOKED', place_code: null, lat: null })
    const lost = ship({ mode: 'LAND', status: 'ARRIVED', lat: null })
    expect(placeNote(lost, false)).toMatch(/^The cross-border customs site or facility of this truck is not known/)
    // between two facilities it drives, on a way of its own
    expect(shown([ship({ mode: 'LAND' })]).carriers).toHaveLength(1)
    expect(wayKey(ship({ mode: 'LAND' }))).not.toBe(wayKey(ship({ mode: 'LAND', ends: [...SHANGHAI, 30, 31] })))
  })
  it('stays off the map without ports, and leaves samples alone', () => {
    const none = ship({ ends: [null, null, ...ALEXANDRIA] })
    expect(shown([none]).carriers).toEqual([])
    const sample = { shipments: [ship({ ends: null })], carriers: [] } as unknown as MapData
    expect(withEstimates(sample, {}, T)).toBe(sample)
  })
  it('flies the short way over the date line', () => {
    const w = straight([35.55, 139.78], LOS_ANGELES)
    expect(w[w.length - 1][2]).toBeLessThan(9000)
    const mid = along(w, 0.5)
    expect(mid.lat).toBeGreaterThan(45)
    expect(Math.abs(mid.lon)).toBeGreaterThan(150)
  })
  it('a delivered shipment stays at its facility, also when it came before the planned arrival', () => {
    const s = ship({ status: 'DELIVERED', status_at: at(-1), place_code: 'F', lat: 30.3, lon: 31.7 })
    expect(shown([s]).shipments[0]).toBe(s)
    expect(shown([s]).carriers).toEqual([])
    // the replay of a day before the delivery
    expect(shown([s], T - 3 * DAY).shipments[0].status).toBe('IN_TRANSIT')
  })
  it('says what is missing', () => {
    expect(placeNote(ship({ ends: null }), false)).toBe('')
    expect(placeNote(ship({ ends: [null, null, 1, 1] }), false)).toMatch(/ports/)
    expect(placeNote(ship({ etd: null }), false)).toMatch(/dates/)
    expect(placeNote(ship({}), true)).toMatch(/estimated/)
    expect(placeNote(ship({}), false)).toBe('')
    expect(placeNote(ship({ status: 'DELIVERED', lat: null }), false)).toMatch(/destination facility/)
    expect(placeNote(ship({ status: 'DELIVERED', lat: 30.3, lon: 31.7 }), false)).toBe('')
  })
})

describe('journey of a shipment', () => {
  const now = {
    ...{ carrier: null, vessel: 'Test Star', voyage: null, docs: '2026-11-29T08:30:00+00:00', gate: null },
    ...{ etd: '2026-12-01T00:00:00+00:00', eta: null, atd: null, ata: null, confirmation: null, loading: null },
  }
  const by = (mode: string, show: DetailKey[], home = false): Fields => ({
    ...{ mode, show, need: show, answer: [], answer_need: [], bill: null },
    ...{ home, hours: home ? ['eta'] : ['docs', 'gate'] },
  })
  it('keeps the hour of a cut-off and the day of a departure when the form is opened and saved', () => {
    const form = formOf({ fields: by('SEA', []), now }, ['vessel', 'voyage', 'docs', 'etd', 'atd'])
    expect(form).toMatchObject({ vessel: 'Test Star', voyage: '', etd: '2026-12-01', atd: '' })
    expect(toSave(by('SEA', []), form)).toMatchObject({ docs: '2026-11-29T08:30:00.000Z', etd: '2026-12-01', atd: '' })
  })
  it('has the hour of the arrival at the facility at home, not of an arrival at a port', () => {
    const eta = '2026-12-02T09:15:00+00:00'
    const home = by('ROAD', ['etd', 'eta'], true)
    expect(nameOfDetail(home, 'eta')).toBe('ARRIVAL AT THE FACILITY (ETA)')
    const form = formOf({ fields: home, now: { ...now, eta } }, ['etd', 'eta'])
    expect(toSave(home, form)).toEqual({ etd: '2026-12-01', eta: '2026-12-02T09:15:00.000Z' })
    expect(formOf({ fields: by('SEA', []), now: { ...now, eta } }, ['eta'])).toEqual({ eta: '2026-12-02' })
  })
  it('has a day for the loading of a truck where a ship has its voyage', () => {
    const [truck, ship] = [by('ROAD', ['vessel', 'voyage']), by('SEA', ['vessel', 'voyage'])]
    expect([kindOf(truck, 'voyage'), kindOf(ship, 'voyage'), kindOf(truck, 'vessel')]).toEqual(['date', 'text', 'text'])
    const form = formOf({ fields: truck, now: { ...now, voyage: '2026-11-30' } }, ['voyage'])
    expect(toSave(truck, form)).toEqual({ voyage: '2026-11-30' })
    expect(tripOf({ mode: 'LAND', voyage: '2026-11-30' })).toMatch(/30/)
    expect(tripOf({ mode: 'LAND', voyage: '2026-11-30' })).not.toContain('2026')
    expect(tripOf({ mode: 'SEA', voyage: '77E' })).toBe('77E')
    expect(tripOf({ mode: 'LAND', voyage: null })).toBeNull()
  })
  it('calls a detail as its way to travel does, and counts what is missing', () => {
    expect(nameOfDetail(by('AIR', ['carrier', 'voyage']), 'voyage')).toBe('FLIGHT')
    expect(nameOfDetail(by('ROAD', ['vessel']), 'vessel')).toBe('TRUCK NUMBER')
    expect(nameOfDetail(by('ROAD', ['vessel', 'voyage']), 'voyage')).toBe('TRUCK LOADING DATE')
    expect(nameOfDetail(by('EXPRESS', ['carrier']), 'carrier')).toBe('CARRIER')
    expect(nameOfDetail(by('SEA', ['vessel']), 'docs')).toBe('DOCUMENTS CUT-OFF (DCO)')
    expect(lacking(by('SEA', ['vessel', 'voyage', 'etd']), { vessel: ' ', etd: '2026-12-01' })).toBe(2)
  })
})
