// @vitest-environment jsdom
// My MAP as a person uses it: the page, its lists and windows, on a globe and a close-up that only write down what they are told.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { disk, fakeIndexedDb } from './support/fakeDisk'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const fake = vi.hoisted(() => ({
  db: {} as object,
  globes: [] as { source: MapSource; did: Record<string, unknown[][]>; gone: boolean }[],
  stages: [] as { did: Record<string, unknown[][]>; onZoomOut?: () => void; onCargo?: (ref: string | null) => void }[],
  cesium: () => Promise.resolve({}) as Promise<object>,
  three: () => Promise.resolve({}) as Promise<object>,
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => fake.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/my-map' }))
// asks for pictures of the Earth seconds after a page opened, when the test is over: mapPreload.test.ts covers it
vi.mock('@/infra/cache/mapcache', async original => ({
  ...(await original<typeof import('@/infra/cache/mapcache')>()),
  warmWorld: () => {},
  warmPoints: () => {},
}))
/** Writes down every command by its name. */
const noted = <T extends object>(own: T) => {
  const did: Record<string, unknown[][]> = {}
  const self = Object.assign(own, { did })
  return new Proxy(self, {
    get: (at, name: string) =>
      name in at || typeof name !== 'string'
        ? at[name as keyof typeof at]
        : (...args: unknown[]) => void (did[name] ??= []).push(args),
  })
}
vi.mock('@/features/my-map/lib/globe', () => ({
  loadCesium: () => fake.cesium(),
  EarthGlobe: class {
    constructor(_: HTMLElement, __: object, source: MapSource) {
      const globe = noted({ source, gone: false, view: () => ({ lat: 1, lon: 2, dist: 3 }), dispose: () => {} })
      globe.dispose = () => void (globe.gone = true)
      fake.globes.push(globe)
      return globe
    }
  },
}))
vi.mock('@/features/my-map/lib/closeup', () => ({
  loadThree: () => fake.three(),
  CloseUpStage: class {
    constructor() {
      const stage = noted({ onZoomOut: undefined, onCargo: undefined })
      fake.stages.push(stage)
      return stage
    }
  },
}))
import MyMapClient from '@/features/my-map/components/MyMapClient'
import type { Carrier, MapData, Ship } from '@/features/my-map/lib/mapLib'
import type { MapSource } from '@/features/my-map/lib/mapSource'
import { applyView } from '@/features/my-map/lib/viewSettings'
import type { W3Port } from '@/features/my-map/lib/w3-types'

const none = <K extends string>(...keys: K[]) => Object.fromEntries(keys.map(k => [k, null])) as Record<K, null>
const ship = (id: string, more: Partial<Ship>): Ship => ({
  ...none('company', 'acid', 'module', 'status_at', 'carrier_key', 'carrier_kind', 'carrier_name', 'carrier_ident'),
  ...none('voyage', 'bl_awb', 'containers', 'origin_code', 'origin', 'origin_country', 'dest_code', 'dest'),
  ...none('dest_country', 'customs', 'place_code', 'place', 'place_kind', 'lat', 'lon', 'shipper', 'consignee'),
  ...none('goods', 'hs_code', 'packages', 'gross_kg', 'cbm', 'incoterm', 'value', 'currency', 'etd', 'eta'),
  ...{ id, organization_id: 'o1', reference: `REF-${id}`, direction: 'IMPORT', mode: 'SEA', status: 'IN_TRANSIT' },
  ...{ is_sample: false, ...more },
})
const VESSEL: Carrier = {
  ...none('ident', 'operator', 'altitude_m', 'nav', 'from_code', 'from', 'to_code', 'to', 'position_at', 'trail'),
  ...{ key: 'v1', kind: 'VESSEL', name: 'Sea Lark', lat: 35, lon: 20, heading: 90, speed_kmh: 30 },
  ...{ state: 'UNDERWAY', leg: 'A', progress: 0.4, eta: '2026-12-28T00:00:00Z', is_sample: false },
  route: [
    [36, 10, 0],
    [31, 30, 2000],
  ],
}
const DATA: MapData = {
  ...{ is_admin: true, now: '2026-12-24T10:00:00Z', carriers: [VESSEL] },
  shipments: [
    ship('1', { carrier_key: 'v1', carrier_kind: 'VESSEL', carrier_name: 'Sea Lark', lat: 35, lon: 20, gross_kg: 900 }),
    ship('2', {
      ...{
        status: 'AT_CUSTOMS',
        place_code: 'EGALY',
        place: 'Alexandria',
        place_kind: 'CUSTOMS',
        lat: 31.2,
        lon: 29.9,
      },
      ...{ organization_id: 'o2', direction: 'EXPORT', packages: 12 },
    }),
  ],
  companies: [
    { id: 'o1', name: 'Nile' },
    { id: 'o2', name: 'Delta' },
  ],
}
// one square country, Egypt
const WORLD = {
  transform: { scale: [1, 1], translate: [0, 0] },
  arcs: [
    [
      [25, 22],
      [10, 0],
      [0, 9],
      [-10, 0],
      [0, -9],
    ],
  ],
  objects: { countries: { geometries: [{ type: 'Polygon', id: '818', properties: { name: 'Egypt' }, arcs: [[0]] }] } },
}
const HOME = {
  ...{ cc: 'EG', home: 'EG' },
  ports: [
    { k: 'S', c: 'EGALY', n: 'Alexandria', la: 31.2, lo: 29.9, r: 1 },
    { k: 'B', c: 'EGSAL', n: 'Salloum', la: 31.5, lo: 25.1, r: 2, x: 'LYMSA', xc: 'LY', xn: 'Musaid' },
  ],
}
const REPLAY = {
  ...{ from: '2026-12-21T10:00:00Z', to: '2026-12-24T10:00:00Z', step_min: 1440, steps: 4 },
  ...{ ships: {}, places: {} },
  carriers: { v1: [0, 1, 2, 3].map(i => [35, 10 + i, 90, 'UNDERWAY', 'A', i / 10]) },
}

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const settle = (ms = 0) => act(() => new Promise(done => setTimeout(done, ms)))
/** Waits for something that takes as long as the machine needs. */
async function until(holds: () => boolean) {
  for (let i = 0; i < 100 && !holds(); i++) await settle(20)
}
const globe = () => fake.globes.at(-1)!
const stage = () => fake.stages.at(-1)!
const last = (name: string) => globe().did[name]?.at(-1)
const NOTE = 'The 3D map could not start on this device, so the 2D map is shown.'

beforeEach(() => {
  fake.globes.length = 0
  fake.stages.length = 0
  fake.cesium = fake.three = () => Promise.resolve({})
  localStorage.clear()
  disk.clear()
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  Object.assign(window, { __bykCountries: Promise.resolve(WORLD), L: undefined, __bykLeaflet: undefined })
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function open(given: Record<string, unknown> = {}, session = false) {
  server = fakeDb({
    ...{ 'rpc.fn_my_map': DATA, 'rpc.fn_map_country_geo': HOME, 'rpc.fn_my_map_replay': REPLAY },
    ...given,
  })
  const auth = { getSession: async () => ({ data: { session: session ? { user: { id: 'u1' } } : null } }) }
  fake.db = { ...server.db, auth }
  page = await partOf(MyMapClient, { isAdmin: true, companyName: 'Nile' })
  await settle()
}

it('the map takes the numbers of the Portal Super Admin when it opens', async () => {
  await open({ 'rpc.fn_map_view': { zoom_in: 30 } })
  await until(() => !!page.button('Zoom in'))
  await page.press('Zoom in')
  expect(last('zoomBy')).toEqual([0.7])
  applyView(null)
})

describe('the filter by Portal Customer', () => {
  const filter = () => page.at.querySelector<HTMLSelectElement>('select[aria-label="Portal Customer"]')
  it('a portal admin sees all Portal Customers or one', async () => {
    await open()
    expect([...(filter()?.options || [])].map(o => o.text)).toEqual(['All Portal Customers', 'Nile', 'Delta'])
    await act(async () => {
      const list = filter()
      if (!list) return
      list.value = 'o2'
      list.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    expect(server.calls.filter(c => JSON.stringify(c).includes('"p_company":"o2"')).length).toBeGreaterThan(0)
    expect(globe().source.satInfo().carriers).toEqual([])
  })
  it('nobody else has it', async () => {
    await open({ 'rpc.fn_my_map': { ...DATA, is_director: true } })
    expect(filter()).toBeNull()
    await page.leave()
    await open({ 'rpc.fn_my_map': { ...DATA, is_admin: false, companies: null } })
    expect(filter()).toBeNull()
  })
})

describe('the globe', () => {
  it('gets the carriers, places and ports, and shows the own country first', async () => {
    await open()
    const { carriers, places } = globe().source.satInfo()
    expect(carriers).toMatchObject([{ key: 'v1', count: 1, active: false, route: VESSEL.route }])
    expect(places).toMatchObject([{ key: 'EGALY', kind: 'CUSTOMS', count: 1 }])
    expect(globe().source.satInfo()).toMatchObject({ homeCc: 'EG', flows: true })
    expect(
      globe()
        .source.satInfo()
        .ports.map(p => p.code),
    ).toEqual(['EGALY', 'EGSAL'])
    await page.leave()
    expect(globe().gone).toBe(true)
  })

  it('a chosen shipment shows its ports with their signs, and the legend names them', async () => {
    await open({ 'rpc.fn_shipment_places': [{ role: 'POF', code: 'EGCAI', name: 'Cairo', lat: 30, lon: 31 }] })
    expect(page.text()).not.toContain('Port of filing (POF)')
    await act(async () => globe().source.satInfo().pick({ type: 'place', key: 'EGALY' }))
    await settle()
    expect(last('setShipPorts')).toMatchObject([[{ code: 'EGCAI', roles: ['POF'] }]])
    expect(page.text()).not.toContain('Port of filing (POF)') // the legend is closed at first
    await page.press('Legend')
    expect(page.text()).toContain('Port of filing (POF)')
    expect(page.text()).not.toContain('Port of loading (POL)')
  })

  it('a device that cannot draw it gets the flat map, and is told', async () => {
    fake.cesium = () => Promise.reject(new Error('no memory'))
    await open()
    expect(page.text()).toContain(NOTE)
    await page.leave()
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    fake.cesium = () => Promise.resolve({})
    await open()
    expect(page.text()).toContain(NOTE)
    expect(fake.globes).toHaveLength(0)
  })

  it('shipments that cannot be read say why', async () => {
    await open({ 'rpc.fn_my_map': { error: { message: 'Not allowed' } } })
    expect(page.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
  })

  it('a pin that is picked opens its details, and the camera goes there', async () => {
    await open()
    await act(async () => globe().source.satInfo().pick({ type: 'carrier', key: 'v1' }))
    expect(last('flyTo')?.slice(0, 2)).toEqual([35, 20])
    expect((last('setRoute') as [{ key: string }])[0].key).toBe('v1')
    expect(last('setData')?.[2]).toBe('v1')
    await act(async () => globe().source.satInfo().pick({ type: 'place', key: 'EGALY' }))
    expect(last('flyTo')?.slice(0, 2)).toEqual([31.2, 29.9])
    expect(last('setRoute')).toEqual([null])
    expect(page.text()).toContain('REF-2')
  })
})

describe('the ports', () => {
  const crossing = () =>
    globe()
      .source.satInfo()
      .ports.find(p => p.code === 'EGSAL') as W3Port
  const code = (call: { value: unknown }) => (call.value as { p_code: string }).p_code

  it('a border crossing shows both sides', async () => {
    await open({
      'rpc.fn_map_port_info': (call: { value: unknown }) =>
        code(call) === 'LYMSA' ? { name: 'Musaid Gate', cc: 'LY' } : { name: 'Salloum Gate', cc: 'EG' },
    })
    await act(async () => globe().source.onPortInfo?.(crossing()))
    expect(page.text()).toContain('Salloum Gate')
    expect(page.text()).toContain('Musaid Gate')
    await page.press('Zoom in here')
    await until(() => !!fake.stages.at(-1)?.did.openCloseUp)
    expect((stage().did.openCloseUp.at(-1) as [object])[0]).toMatchObject({
      ...{ type: 'place', key: 'pin:EGSAL', name: 'Salloum Gate', sub: 'TWIN|EG|LY|Musaid Gate|LYMSA', cargo: [] },
    })
  })

  it('without a connection the ports and details of the last visit stay on the screen', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb())
    const info = { name: 'Salloum Gate', cc: 'EG' }
    await open({ 'rpc.fn_map_port_info': info }, true)
    await act(async () => globe().source.onPortInfo?.(crossing()))
    const kept = (what: string) => [...(disk.get('byk-map')?.keys() ?? [])].filter(k => k.includes(what)).length
    await until(() => kept('fn_map_country_geo') > 0 && kept('fn_map_port_info') === 2)
    await page.leave()

    const down = () => new Promise(done => setTimeout(done, 40)).then(() => ({ error: { message: 'Down' } }))
    await open({}, true)
    const rpc = server.db.rpc
    const slow = (name: string, args?: unknown) =>
      name === 'fn_my_map' ? rpc(name, args) : down().then(({ error }) => ({ data: null, error }))
    await page.leave()
    fake.db = { ...fake.db, rpc: slow }
    page = await partOf(MyMapClient, { isAdmin: true, companyName: 'Nile' })
    await settle(100)
    await until(() => globe().source.satInfo().ports?.length === 2)
    expect(globe().source.satInfo().ports).toHaveLength(2)
    await act(async () => globe().source.onPortInfo?.(crossing()))
    await until(() => page.text().includes('Salloum Gate'))
    expect(page.text()).toContain('Salloum Gate')
  })
})

describe('the close-up', () => {
  it('opens from the globe, marks the cargo, and goes back when zoomed out', async () => {
    await open()
    await act(async () => globe().source.onZoomIn?.({ type: 'carrier', key: 'v1' }))
    await until(() => !!fake.stages.at(-1)?.did.openCloseUp)
    expect((stage().did.openCloseUp.at(-1) as [object])[0]).toMatchObject({
      ...{ type: 'carrier', name: 'Sea Lark', cargo: [{ ref: 'REF-1', label: '900 kg' }] },
    })
    expect(page.text()).toContain('CLOSE-UP')
    expect(stage().did.setStagePad.at(-1)).toEqual([370])
    await act(async () => stage().onCargo?.('REF-1'))
    expect(stage().did.focusCargo.at(-1)).toEqual(['REF-1'])
    await act(async () => stage().onZoomOut?.())
    expect(page.text()).not.toContain('CLOSE-UP')
    expect(stage().did.closeCloseUp).toBeDefined()
  })

  it('stays closed when its engine cannot be loaded', async () => {
    fake.three = () => Promise.reject(new Error('offline'))
    await open()
    await act(async () => globe().source.onZoomIn?.({ type: 'place', key: 'EGALY' }))
    await settle()
    expect(fake.stages).toHaveLength(0)
    expect(page.text()).not.toContain('CLOSE-UP')
  })
})

describe('search and replay', () => {
  it('a search that leaves one shipment goes to it', async () => {
    await open()
    await page.type('REF-2', 'input[type=search]')
    await until(() => !!last('flyTo'))
    expect(last('flyTo')?.slice(0, 2)).toEqual([31.2, 29.9])
    expect((last('setData') as [unknown[], unknown[]])[0]).toHaveLength(0)
  })

  it('a search finds a shipment by its orders, and the list does not show them', async () => {
    const found = [{ kind: 'PO', no: 'PO-77', line: 2, code: 'DYE-2', name: 'Indigo' }]
    await open({ 'rpc.fn_map_order_search': [{ id: '2', w: [1], found }] })
    await page.type('indigo', 'input[type=search]')
    expect(page.text()).toContain('Searching…')
    await until(() => !!last('flyTo'))
    expect(last('flyTo')?.slice(0, 2)).toEqual([31.2, 29.9])
    expect(page.text()).toContain('REF-2')
    expect(page.text()).not.toMatch(/PO-77|DYE-2|Indigo/)
    expect(server.calls.find(c => c.on === 'rpc.fn_map_order_search')?.value).toMatchObject({ p_words: ['indigo'] })
  })

  it('orders that cannot be searched say why, and the rest of the search still works', async () => {
    await open({ 'rpc.fn_map_order_search': { error: { message: 'Not allowed' } } })
    await page.type('REF-2', 'input[type=search]')
    await until(() => !!last('flyTo'))
    expect(page.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
    expect(last('flyTo')?.slice(0, 2)).toEqual([31.2, 29.9])
  })

  it('the list leaves out the delivered shipments, a search finds them, also one the map did not have', async () => {
    const recent = ship('3', { status: 'DELIVERED' })
    const old = ship('OLD', { status: 'DELIVERED' })
    await open({ 'rpc.fn_my_map': { ...DATA, shipments: [...DATA.shipments, recent] } })
    const rows = () => [...page.at.querySelectorAll('.byk-mm-row')].map(r => r.textContent?.match(/REF-(\d|OLD)/)?.[0])
    expect(rows()).toEqual(['REF-1', 'REF-2'])
    await page.type('REF-3', 'input[type=search]')
    await until(() => rows().length === 1)
    expect(rows()).toEqual(['REF-3'])

    const { rpc } = fake.db as { rpc: (name: string, args?: { p_find?: string[] }) => unknown }
    const asked: unknown[] = []
    const answer = { data: { ...DATA, shipments: [old] }, error: null }
    fake.db = Object.assign(fake.db as object, {
      rpc: (name: string, args?: { p_find?: string[] }) =>
        args?.p_find ? (asked.push(args), Promise.resolve(answer)) : rpc(name, args),
    })
    await page.type('ref-old', 'input[type=search]')
    await until(() => rows().includes('REF-OLD'))
    expect(rows()).toEqual(['REF-OLD'])
    expect(asked).toEqual([{ p_company: undefined, p_routes: false, p_find: ['ref-old'] }])
    await page.type('', 'input[type=search]')
    await until(() => rows().length === 2)
    expect(rows()).toEqual(['REF-1', 'REF-2'])
  })

  it('the replay puts the ship where it was, and a period without an answer says why', async () => {
    await open()
    const toggle = [...page.at.querySelectorAll('button')].find(b =>
      /replay/i.test(b.getAttribute('aria-label') || b.title || b.textContent || ''),
    )
    await act(async () => toggle?.click())
    expect(server.last('rpc.fn_my_map_replay', 'call')).toEqual({ p_company: null, p_hours: 72, p_step_min: 30 })
    expect((last('setData') as [{ lon: number }[]])[0][0].lon).toBeCloseTo(10, 0)
    server.answers['rpc.fn_my_map_replay'] = { error: { message: 'Too long' } }
    await page.type('24', '[aria-label=Period]')
    expect(server.last('rpc.fn_my_map_replay', 'call')).toMatchObject({ p_hours: 24, p_step_min: 10 })
    expect(page.text()).toContain('Too long')
    expect((last('setData') as [{ lon: number }[]])[0][0].lon).toBe(20)
  })
})
