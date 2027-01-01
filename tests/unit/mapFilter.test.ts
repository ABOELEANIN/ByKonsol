import { describe, expect, it } from 'vitest'
import {
  carriersOf,
  flowsOf,
  hasMissing,
  inKpi,
  kpiCountsOf,
  listed,
  passes,
  perOrganization,
  placesOf,
  pointsOf,
  shipsOf,
  statusCountsOf,
  withDelivered,
  type MapFilter,
} from '@/features/my-map/lib/mapFilter'
import { choicesOf, keptChoices } from '@/features/my-map/lib/mapChoices'
import { findsOf, orderWords } from '@/features/my-map/lib/orderSearch'
import { cargoColors, closeUpPlace, closeUpShips, closeUpSpec } from '@/features/my-map/lib/closeUpOf'
import type { Carrier, MapData, Ship } from '@/features/my-map/lib/mapLib'

const NOW = Date.parse('2026-06-10T12:00:00Z')
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString()
const ship = (id: string, more: Partial<Ship> = {}) =>
  ({ id, organization_id: 'c', reference: id, direction: 'IMPORT', mode: 'SEA', status: 'IN_TRANSIT', ...more }) as Ship
const carrier = (key: string) => ({ key, kind: 'VESSEL', name: key, lat: 1, lon: 2, state: 'UNDERWAY' }) as Carrier
const NONE: MapFilter = {
  dir: '',
  mode: '',
  load: '',
  module: '',
  partner: '',
  lsp: '',
  port: '',
  customs: false,
  q: '',
}
const ids = (list: Ship[]) => list.map(s => s.id)

describe('filters of My MAP', () => {
  const s = ship('1', {
    category: 'OFR',
    load: 'CNS',
    module: 'FIN',
    shipper: 'Lotus',
    consignee: 'Nile',
    lsp: 'Fast',
    dest_code: 'EGALY',
  })

  it('shows everything without a filter', () => expect(passes(s, NONE)).toBe(true))

  it.each([
    [{ dir: 'IMPORT' }, true],
    [{ dir: 'EXPORT' }, false],
    [{ mode: 'AIR' }, false],
    [{ mode: 'OFR' }, true],
    [{ q: 'sea' }, true],
    [{ load: 'CNS' }, true],
    [{ load: 'FCL' }, false],
    [{ q: 'consolidation' }, true],
    [{ module: 'FOU' }, false],
    [{ partner: 'Lotus' }, true],
    [{ partner: 'Nile' }, true],
    [{ partner: 'Other' }, false],
    [{ lsp: 'Fast' }, true],
    [{ lsp: 'Slow' }, false],
    [{ port: 'EGALY' }, true],
    [{ port: 'CNSHA' }, false],
    [{ customs: true }, false],
    [{ q: ' lotus ' }, true],
    [{ q: 'nothing' }, false],
  ])('%j gives %s', (f, shown) => expect(passes(s, { ...NONE, ...f })).toBe(shown))

  it('a shipment is found under its own master category only', () => {
    const by = (mode: string, category: string | null) => passes(ship('9', { category }), { ...NONE, mode })
    expect(by('IRF', 'IRF')).toBe(true)
    expect(by('DRF', 'IRF')).toBe(false)
    expect(by('OFR', null)).toBe(false)
    expect(by('', null)).toBe(true)
  })

  it('the customs layer keeps what is at the border and what misses a document', () => {
    const f = { ...NONE, customs: true }
    expect(passes(ship('2', { status: 'CLEARED' }), f)).toBe(true)
    const missing = { docs: [{ code: 'INVOICE', state: 'MISSING' }] } as Ship['cx']
    expect(passes(ship('3', { cx: missing }), f)).toBe(true)
    expect(hasMissing(ship('4', { cx: { hold: true } as Ship['cx'] }))).toBe(true)
    expect(hasMissing(ship('5'))).toBe(false)
  })
})

describe('the search in the orders of My MAP', () => {
  it('asks for each word once, never for one letter, and for twenty at most', () => {
    expect(orderWords(' PO-1  Dye po-1 x ')).toEqual(['po-1', 'dye'])
    expect(orderWords('po-1, dye;zip')).toEqual(['po-1', 'dye', 'zip'])
    expect(orderWords(Array.from({ length: 25 }, (_, i) => `w${i}`).join(' '))).toHaveLength(20)
  })

  it('every word must be in the shipment or in its orders', () => {
    const orders = findsOf(['po-1', 'dye'], [{ id: 'real', w: [2] }])
    const s = ship('1', { shipment_id: 'real', shipper: 'Lotus' })
    expect(passes(s, { ...NONE, q: 'dye lotus', orders })).toBe(true)
    expect(passes(s, { ...NONE, q: 'dye po-1', orders })).toBe(false)
    expect(passes(ship('2'), { ...NONE, q: 'dye', orders })).toBe(false)
  })
})

describe('counts of My MAP', () => {
  it('counts arrivals of the next 7 days, not the past, not what has arrived', () => {
    const soon = (more: Partial<Ship>) => inKpi(ship('x', more), 'ARRIVING', NOW)
    expect(soon({ eta: day(0) })).toBe(true)
    expect(soon({ eta: day(7) })).toBe(true)
    expect(soon({ eta: day(7.1) })).toBe(false)
    expect(soon({ eta: day(-0.1) })).toBe(false)
    expect(soon({ eta: null })).toBe(false)
    expect(soon({ eta: day(1), status: 'AT_CUSTOMS' })).toBe(false)
  })

  it('counts deliveries of the last 7 days', () => {
    const list = [
      ship('1', { status: 'DELIVERED', status_at: day(-6) }),
      ship('2', { status: 'DELIVERED', status_at: day(-8) }),
      ship('3', { status: 'DELIVERED', status_at: null as unknown as string }),
      ship('4', { status: 'EXPORT_CUSTOMS' }),
    ]
    expect(kpiCountsOf(list, NOW)).toMatchObject({ DELIVERED_WEEK: 1, CUSTOMS: 1, IN_TRANSIT: 0, HOLD: 0 })
    expect(statusCountsOf(list)).toEqual({ DELIVERED: 3, EXPORT_CUSTOMS: 1 })
    expect(inKpi(list[0], '', NOW)).toBe(true)
  })

  it('counts each organization, also one without shipments', () => {
    const list = [ship('1', { organization_id: 'a' }), ship('2', { organization_id: 'a', status: 'AT_CUSTOMS' })]
    const [a, b] = perOrganization(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      list,
      NOW,
    )
    expect(a).toMatchObject({ n: 2, transit: 1, customs: 1 })
    expect(b).toMatchObject({ n: 0, transit: 0, customs: 0, delayed: 0 })
  })
})

describe('what is drawn on My MAP', () => {
  const list = [
    ship('1', { carrier_key: 'v', lat: 1, lon: 1 }),
    ship('2', { carrier_key: 'w', status: 'BOOKED', lat: 5, lon: 6, place: 'Suez', place_code: 'EGSUZ' }),
    ship('3', { status: 'ARRIVED', lat: 5, lon: 6, place: 'Suez', place_code: 'EGSUZ', direction: 'EXPORT' }),
    ship('4', { status: 'ARRIVED', lat: null, lon: null }),
  ]

  it('shows a carrier with goods on board, and while searching also the one waited for', () => {
    const all = [carrier('v'), carrier('w'), carrier('z')]
    expect(carriersOf(all, list, false).map(x => [x.c.key, ids(x.ships)])).toEqual([['v', ['1']]])
    expect(carriersOf(all, list, true).map(x => x.c.key)).toEqual(['v', 'w'])
  })

  it('puts shipments at the same place together and leaves out those without a position', () => {
    const places = placesOf(list)
    expect(places).toHaveLength(1)
    expect(places[0]).toMatchObject({ key: 'EGSUZ', name: 'Suez', kind: 'SITE' })
    expect(ids(places[0].ships)).toEqual(['2', '3'])
    expect(pointsOf(list)).toEqual([
      [1, 1],
      [5, 6],
      [5, 6],
    ])
  })

  it('colours a carrier by what it brings', () => {
    const on = (...dirs: Ship['direction'][]) =>
      flowsOf(dirs.map((d, i) => ship(String(i), { carrier_key: 'v', direction: d }))).v
    expect(on('IMPORT', 'IMPORT')).toBe('IMPORT')
    expect(on('LOCAL')).toBe('LOCAL')
    expect(on('LOCAL', 'EXPORT')).toBe('EXPORT')
    expect(on('IMPORT', 'EXPORT')).toBe('MIXED')
    expect(on('IMPORT', 'EXPORT', 'LOCAL')).toBe('MIXED')
  })

  it('finds the shipments of what was chosen', () => {
    const data = { shipments: list, carriers: [] as Carrier[] } as MapData
    expect(ids(shipsOf({ type: 'ship', id: '4' }, data, []))).toEqual(['4'])
    expect(ids(shipsOf({ type: 'carrier', key: 'v' }, data, list))).toEqual(['1'])
    expect(ids(shipsOf({ type: 'place', key: 'EGSUZ' }, data, list))).toEqual(['2', '3'])
  })

  it('lists the choices once and in order', () => {
    const c = choicesOf([
      ship('1', { module: 'FOU', shipper: 'B', consignee: 'A', load: 'LCL', origin_code: 'X', origin: 'Zeta' }),
      ship('2', { module: 'FIN', shipper: 'A', consignee: null as unknown as string, dest_code: 'Y', dest: 'Alpha' }),
    ])
    expect(c).toEqual({
      ...{ mods: ['FIN', 'FOU'], parts: ['A', 'B'], lsps: [] },
      ...{ loads: expect.any(Array), equipment: expect.any(Array) },
      ports: [
        ['Y', 'Alpha'],
        ['X', 'Zeta'],
      ],
    })
  })

  it('filters by any type of equipment, and offers all of them', () => {
    const ships = [ship('1', { equipment: '(2/20GP, 1/40HC)' }), ship('2', { equipment: '(12.50/CBM)' }), ship('3', {})]
    const f = { ...{ dir: '', mode: '', load: '', module: '', partner: '', lsp: '', port: '', q: '' }, customs: false }
    const found = (equipment: string) => ids(ships.filter(s => passes(s, { ...f, equipment })))
    expect(['40HC', '20GP', 'CBM', 'DBOP', ''].map(found)).toEqual([['1'], ['1'], ['2'], [], ['1', '2', '3']])
    const { equipment } = choicesOf([...ships, ship('4', { equipment: '(1/45HC)' })])
    expect(equipment.filter(e => e.here).map(e => e.code)).toEqual(['20GP', '40HC', 'CBM', '45HC'])
    expect(equipment.map(e => e.code)).toEqual(expect.arrayContaining(['KGM', 'DBOP', 'TROP', 'JMCL', '20TK']))
  })

  it('the flow narrows the load types, and the load type the equipment', () => {
    const ships = [
      ship('1', { module: 'FIN', load: 'CNS', equipment: '(1/40HC)' }),
      ship('2', { module: 'FIN', load: 'FTL', equipment: '(1/TRCL)' }),
      ship('3', { module: 'LIN', load: 'LTL', equipment: '(1/DBOP)' }),
      ship('4', { module: 'FIN', equipment: '(120/KGM)' }),
    ]
    const loads = (flow: string) => choicesOf(ships, flow).loads.map(l => (l.here ? l.code : l.code.toLowerCase()))
    expect(loads('')).toEqual(['fcl', 'lcl', 'CNS', 'FTL', 'LTL', 'grp'])
    expect(loads('FIN')).toEqual(['fcl', 'lcl', 'CNS', 'FTL', 'ltl', 'grp'])
    expect(loads('LIN')).toEqual(['ftl', 'LTL', 'grp'])
    const types = (flow: string, load: string) => choicesOf(ships, flow, load).equipment.map(e => e.code)
    expect(types('FIN', 'CNS')).toEqual('20GP 40GP 40HC 20OT 40OT 20RF 40RF 20FR 40FR 20TK'.split(' '))
    const abroad = ['JMOP', 'JMCL', 'JMRF', 'TROP', 'TRCL', 'TRRF']
    const atHome = ['TMOP', 'TMCL', 'TMRF', 'DBOP', 'DBCL', 'DBRF', ...abroad]
    expect(types('FIN', 'FTL')).toEqual(abroad)
    expect(types('', 'FTL')).toEqual(atHome)
    expect(types('FIN', 'LCL')).toEqual(['CBM'])
    expect(types('LIN', '')).toEqual(['KGM', ...atHome])
    expect(types('FIN', '')).toEqual(expect.arrayContaining(['40HC', 'CBM', 'KGM', 'JMCL']))
    expect(types('FIN', '')).not.toContain('DBOP')
    // what no longer fits is taken away, what fits stays
    expect(keptChoices(ships, 'LIN', 'CNS', '40HC')).toEqual({ load: '', equipment: '' })
    expect(keptChoices(ships, 'FIN', 'CNS', '40HC')).toEqual({ load: 'CNS', equipment: '40HC' })
    expect(keptChoices(ships, '', 'FTL', '40HC')).toEqual({ load: 'FTL', equipment: '' })
  })

  it('the flow narrows the load types, and the load type the equipment', () => {
    const ships = [
      ship('1', { module: 'FIN', load: 'CNS', equipment: '(1/40HC)' }),
      ship('2', { module: 'FIN', load: 'FTL', equipment: '(1/TRC)' }),
      ship('3', { module: 'LIN', load: 'LTL', equipment: '(1/DBB)' }),
      ship('4', { module: 'FIN', equipment: '(120/KGM)' }),
    ]
    const loads = (flow: string) => choicesOf(ships, flow).loads.map(l => (l.here ? l.code : l.code.toLowerCase()))
    expect(loads('')).toEqual(['fcl', 'lcl', 'CNS', 'FTL', 'LTL', 'grp'])
    expect(loads('FIN')).toEqual(['fcl', 'lcl', 'CNS', 'FTL', 'ltl', 'grp'])
    expect(loads('LIN')).toEqual(['ftl', 'LTL', 'grp'])
    const types = (flow: string, load: string) => choicesOf(ships, flow, load).equipment.map(e => e.code)
    expect(types('FIN', 'CNS')).toEqual('20GP 40GP 40HC 20OT 40OT 20RF 40RF 20FR 40FR 20TK'.split(' '))
    expect(types('FIN', 'FTL')).toEqual(['JMC', 'TRC'])
    expect(types('', 'FTL')).toEqual(['TMN', 'DBB', 'JMB', 'JMC', 'TRO', 'TRC'])
    expect(types('FIN', 'LCL')).toEqual(['CBM'])
    expect(types('LIN', '')).toEqual(['KGM', 'TMN', 'DBB', 'JMB', 'TRO', 'TRC'])
    expect(types('FIN', '')).toEqual(expect.arrayContaining(['40HC', 'CBM', 'KGM', 'JMC']))
    expect(types('FIN', '')).not.toContain('DBB')
    // what no longer fits is taken away, what fits stays
    expect(keptChoices(ships, 'LIN', 'CNS', '40HC')).toEqual({ load: '', equipment: '' })
    expect(keptChoices(ships, 'FIN', 'CNS', '40HC')).toEqual({ load: 'CNS', equipment: '40HC' })
    expect(keptChoices(ships, '', 'FTL', '40HC')).toEqual({ load: 'FTL', equipment: '' })
  })

  it('draws the close-up of a carrier, a place and a clicked port', () => {
    const data = { shipments: list, carriers: [carrier('v')] } as MapData
    const pin = { code: 'SUZ', unl: 'EGSUZ', kind: 'PORT', name: 'Suez port' }
    const at = (key: string, port = null as typeof pin | null) => {
      const to = { type: 'place' as const, key }
      return closeUpSpec(key, closeUpShips(to, data, port), null, closeUpPlace(to, data, port))
    }
    expect(at('EGSUZ')).toMatchObject({ type: 'place', name: 'Suez', cargo: [{ ref: '2' }, { ref: '3' }] })
    expect(at('pin:SUZ', pin)).toMatchObject({ kind: 'PORT', name: 'Suez port', cargo: [{ ref: '2' }, { ref: '3' }] })
    expect(at('pin:SUZ')).toBeNull()
    expect(at('GONE')).toBeNull()
    // a truck at the border brings the name and flag of the other side
    const border = { cc: 'IL', name: 'Nizana', code: 'ILNZN' }
    const site = { place_code: 'EGAWJ', place: 'Al Awja', place_kind: 'CUSTOMS', lat: 30.9, lon: 34.4, border }
    const crossing = {
      shipments: [ship('9', { mode: 'LAND', load: 'FTL', ...site })],
      carriers: [],
    } as unknown as MapData
    const gate = { type: 'place' as const, key: 'EGAWJ' }
    expect(closeUpShips(gate, crossing, null)).toHaveLength(1)
    expect(closeUpPlace(gate, crossing, null)).toMatchObject({
      kind: 'CUSTOMS',
      country: 'EG',
      sub: 'TWIN|EG|IL|Nizana|ILNZN',
    })
    const aboard = closeUpShips({ type: 'carrier', key: 'v' }, data, null)
    expect(closeUpSpec('v', aboard, carrier('v'), null)).toMatchObject({ type: 'carrier', cargo: [{ ref: '1' }] })
    // a tanker is drawn as a tanker
    const tanker = { ...carrier('v'), vessel_type: 'TANKER' }
    expect(closeUpSpec('v', aboard, tanker, null)).toMatchObject({ vtype: 'TANKER' })
    expect(new Set(Object.values(cargoColors(list))).size).toBe(4)
  })
})

describe('delivered shipments', () => {
  const [open, done] = [ship('1'), ship('2', { status: 'DELIVERED' })]
  it('are not in the list beside the map, unless somebody searches or asks for them', () => {
    expect(ids(listed([open, done], false))).toEqual(['1'])
    expect(ids(listed([done, open], true))).toEqual(['1', '2'])
  })
  it('of long ago join the map when the search finds them, each once and only of the chosen Portal Customer', () => {
    const map = { shipments: [open], carriers: [] } as unknown as MapData
    const other = ship('3', { organization_id: 'd' })
    expect(ids(withDelivered(map, [open, done, other], '')?.shipments || [])).toEqual(['1', '2', '3'])
    expect(ids(withDelivered(map, [done, other], 'c')?.shipments || [])).toEqual(['1', '2'])
    expect(withDelivered(map, [open], '')).toBe(map)
    expect(withDelivered(map, [], '')).toBe(map)
    expect(withDelivered(null, [done], '')).toBeNull()
  })
})
