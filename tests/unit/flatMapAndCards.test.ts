// @vitest-environment jsdom
// The flat view of My MAP on a map that only writes down what was drawn, the card of a shared shipment, and the module badges.
import { act, createElement as h } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { System } from '@/app/(dashboard)/settings/parts'
import { useModuleBadgeSplit } from '@/features/company/features'
import { useFlatMap } from '@/features/my-map/components/useFlatMap'
import { ModuleBadge } from '@/features/navigation/components/SidebarParts'
import SharedShipmentCard, { type Shared } from '@/features/shipments/components/SharedShipmentCard'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: backend.push }),
  usePathname: () => '/x',
  useSearchParams: () => null,
}))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  backend.push.mockClear()
  localStorage.clear()
})

type Point = [number, number]
type Drawn = {
  what: string
  at: Point | Point[]
  options: Record<string, unknown>
  on: Record<string, () => void>
  tip: string
}
/** A map of 10 points per degree: `drawn` is what each layer holds now. */
function fakeMap() {
  const layer = () => {
    const held: Drawn[] = []
    return { held, clearLayers: () => held.splice(0) }
  }
  const layers = { marks: layer(), route: layer(), flow: layer() }
  const put = (what: string, at: Point | Point[], options: Record<string, unknown> = {}) => {
    const d: Drawn = { what, at, options, on: {}, tip: '' }
    const self = {
      on: (name: string, does: () => void) => ((d.on[name] = does), self),
      bindTooltip: (tip: string) => ((d.tip = tip), self),
      addTo: (to: { held: Drawn[] }) => (to.held.push(d), self),
    }
    return self
  }
  const list = document.createElement('div')
  const popup = {
    setLatLng: () => popup,
    setContent: (html: string) => ((list.innerHTML = html), popup),
    openOn: () => popup,
    getElement: () => list,
  }
  const map = {
    ...{ getZoom: () => 3, flyTo: vi.fn(), flyToBounds: vi.fn(), fitBounds: vi.fn(), closePopup: vi.fn() },
    latLngToLayerPoint: ([lat, lon]: Point) => ({ x: lon * 10, y: -lat * 10 }),
    layerPointToLatLng: (p: { x: number; y: number }) => ({ lat: -p.y / 10, lng: p.x / 10 }),
  }
  const L = {
    marker: (at: Point, o: Record<string, unknown>) => put('mark', at, o),
    polyline: (at: Point[], o: Record<string, unknown>) => put('line', at, o),
    ...{ divIcon: (o: object) => o, point: (x: number, y: number) => ({ x, y }), popup: () => popup },
  }
  Object.assign(window, { L })
  return { map, layers, list }
}

type FlatIn = Parameters<typeof useFlatMap>[0]
const Flat = ({ p }: { p: FlatIn }) => {
  useFlatMap(p)
  return null
}
const place = (key: string, lat: number, lon: number, kind = 'PORT') => ({
  ...{ key, name: `<${key}>`, kind, lat, lon, ships: ['1', '2', '3', '4'].map(reference => ({ reference })) },
})
const carrier = (key: string, lat: number, lon: number, more: object = {}) => ({
  c: { key, name: key, kind: 'VESSEL', lat, lon, heading: 45, state: 'UNDERWAY', leg: 'A', progress: 0.5, ...more },
  ships: [{ reference: '1' }],
})
const flat = (more: object = {}) => {
  const { map, layers, list } = fakeMap()
  const does = { setSel: vi.fn(), setSpider: vi.fn() }
  const p = (now: object = {}) =>
    ({
      ...{ routes: {}, sel: null, mapReady: true, flows: false, data: {}, byCompany: false, compColor: {}, z2: 3 },
      ...{
        ringOf: () => '#0f0',
        priOf: () => 1,
        spider: null,
        carriers: [],
        places: [],
        selCarrier: null,
        track: null,
      },
      ...{ mapRef: { current: map }, layerRef: { current: layers.marks }, routeLayerRef: { current: layers.route } },
      ...{ flowLayerRef: { current: layers.flow }, fittedRef: { current: false }, homeOnRef: { current: false } },
      ...{ flowOf: {}, ...does, ...more, ...now },
    }) as unknown as FlatIn
  return { map, layers, list, does, p }
}

it('flat map: every place and carrier has its mark; pressing one selects it and goes there', async () => {
  const { map, layers, does, p } = flat({
    places: [place('ALY', 31, 29)],
    carriers: [carrier('v1', 0, 0), carrier('t1', 10, 60, { kind: 'TRUCK', state: 'PORT', heading: null })],
  })
  const part = await partOf(Flat, { p: p() })
  expect(layers.marks.held.map(d => d.options.title).sort()).toEqual(['<ALY>', 't1', 'v1'])
  expect(map.fitBounds).toHaveBeenCalledTimes(1)
  const mark = (title: string) => layers.marks.held.find(d => d.options.title === title)!
  expect(mark('<ALY>').tip).toBe('<b>&lt;ALY&gt;</b><br>4 × 1, 2, 3…') // a name never becomes a part of the page
  mark('<ALY>').on.click()
  expect(does.setSel).toHaveBeenLastCalledWith({ type: 'place', key: 'ALY' })
  expect(map.flyTo.mock.lastCall?.slice(0, 2)).toEqual([[31, 29], 9])
  mark('v1').on.click()
  expect(map.flyTo.mock.lastCall?.slice(0, 2)).toEqual([[0, 0], 6])
  await part.show({ p: { ...p({ sel: { type: 'place', key: 'ALY' } }) } })
  expect(mark('<ALY>').options.zIndexOffset).toBe(2000)
  await part.leave()
})

it('flat map: marks on one spot become one badge that spreads out, or zooms in when there are many', async () => {
  const near = ['a', 'b', 'c'].map((key, i) => place(key, 10, 10 + i))
  const { map, layers, list, does, p } = flat({ places: near })
  const part = await partOf(Flat, { p: p() })
  expect(layers.marks.held).toHaveLength(1)
  layers.marks.held[0].on.mouseover()
  const rows = list.querySelectorAll<HTMLElement>('[data-i]')
  expect(rows).toHaveLength(3)
  expect(list.querySelector('a, b > a')).toBeNull()
  rows[1].click()
  expect(does.setSel).toHaveBeenLastCalledWith({ type: 'place', key: 'b' })
  layers.marks.held[0].on.click()
  const spread = does.setSpider.mock.lastCall?.[0]
  expect(spread).toEqual({ keys: ['a', 'b', 'c'], lat: 10, lon: 10 })
  await part.show({ p: p({ spider: spread }) })
  const marks = layers.marks.held.filter(d => d.what === 'mark')
  expect(marks).toHaveLength(3)
  expect(new Set(marks.map(d => String(d.at))).size).toBe(3)
  await part.show({ p: p({ places: Array.from({ length: 9 }, (_, i) => place(`p${i}`, 10, 10 + i / 10)) }) })
  layers.marks.held[0].on.click()
  expect(map.flyToBounds).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('flat map: the way of the chosen carrier, what it made of it, and the ways of all, also over the date line', async () => {
  const over = [
    [0, 170, 0],
    [0, -170, 100],
  ] as [number, number, number][]
  const v1 = carrier('v1', 0, 0)
  const back = carrier('v2', 5, 5, { leg: 'B' })
  const track = [
    { lat: 0, lon: -179, f: null },
    { lat: 0, lon: 179, f: null },
  ]
  const ways = { carriers: [v1, back, carrier('v3', 9, 9)], routes: { v1: over, v2: over, v3: null } }
  const { layers, p } = flat({ ...ways, selCarrier: v1.c, track, flows: true, flowOf: { v1: 'IMPORT', v2: 'EXPORT' } })
  const part = await partOf(Flat, { p: p() })
  const lines = (of: { held: Drawn[] }) => of.held.map(d => d.at)
  expect(layers.route.held).toHaveLength(3) // made, still to go, and the track of the replay
  expect(lines(layers.route)[2]).toEqual([
    [0, -179],
    [0, -181],
  ])
  expect(lines(layers.flow)).toEqual([
    [
      [0, 170],
      [0, 190],
    ],
    [
      [0, -170],
      [0, -190],
    ],
  ])
  expect(layers.flow.held.map(d => d.options.opacity)).toEqual([0.85, 0.35])
  await part.show({
    p: p({
      selCarrier: {
        ...v1.c,
        trail: [
          [0, 0],
          [1, 1],
        ],
        state: 'PORT',
      },
      track: null,
      flows: false,
    }),
  })
  expect(layers.route.held).toHaveLength(2)
  expect(layers.flow.held).toHaveLength(0)
  await part.leave()
})

const shared = (more: Partial<Shared> = {}) =>
  ({
    ...{ root: 'r1', owner_id: 'o1', my_company: 'o1', my_run: 'run1' },
    parties: [
      { organization_id: 'o1', name: 'Bakery', role: 'owner', run_id: 'run1', run_status: 'IN_PROGRESS' },
      { organization_id: 'o2', name: 'Port', role: 'broker', run_id: null, run_status: null },
    ],
    milestones: [
      { step: 'Loaded', company: 'Bakery', status: 'COMPLETED', completed_at: '2026-12-01' },
      { step: 'Arrived', company: 'Port', status: 'ODD', completed_at: null },
    ],
    ...more,
  }) as unknown as Shared

it('shared shipment: the owner adds an organization; a refusal says why and changes nothing', async () => {
  server.answers['rpc.fn_shipment_party_candidates'] = [{ organization_id: 'o3', name: 'Carrier' }]
  server.answers['rpc.fn_shipment_add_party'] = { error: { message: 'Not allowed' } }
  const part = await partOf(SharedShipmentCard, { shipmentId: 'run1', initial: shared(), isLogisticsManager: true })
  await part.unfold()
  for (const words of ['2 organizations', '2 common milestones', 'NOT STARTED', 'broker', 'COMPLETED · '])
    expect(part.text()).toContain(words)
  expect(part.button('ADD ORGANIZATION')?.disabled).toBe(true)
  await part.type('o3', 'select')
  await part.press('ADD ORGANIZATION')
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_shipment_add_party'] = null
  const three = [...shared().parties, { ...shared().parties[1], organization_id: 'o3', name: 'Carrier' }]
  server.answers['rpc.fn_shipment_shared'] = shared({ parties: three })
  await part.press('ADD ORGANIZATION')
  expect(server.last('rpc.fn_shipment_add_party', 'call')).toEqual({ p_shipment: 'r1', p_company: 'o3' })
  expect(part.text()).toContain('3 organizations')
  expect(part.text()).toContain('Organization added to the shipment')
  await part.leave()
})

it('shared shipment: another organization starts its own process, or opens the one it has', async () => {
  const mine = { my_company: 'o2', my_run: null, milestones: [] }
  const props = { shipmentId: 'run1', initial: shared(mine), isLogisticsManager: true }
  server.answers['rpc.fn_shipment_join'] = { error: { message: 'No process' } }
  const part = await partOf(SharedShipmentCard, props)
  await part.unfold()
  expect(part.text()).toContain('No milestones yet')
  expect(part.button('ADD ORGANIZATION')).toBeUndefined()
  await part.type('LOU', 'select')
  await part.press('START OUR PROCESS')
  expect(part.text()).toContain('No process')
  expect(backend.push).not.toHaveBeenCalled()
  server.answers['rpc.fn_shipment_join'] = 'run2'
  await part.press('START OUR PROCESS')
  expect(server.last('rpc.fn_shipment_join', 'call')).toEqual({ p_shipment: 'r1', p_module: 'LOU' })
  expect(backend.push).toHaveBeenCalledWith('/shipments/run2')
  await part.leave()
  const has = await partOf(SharedShipmentCard, { ...props, initial: shared({ my_company: 'o2', my_run: 'run2' }) })
  await has.unfold()
  expect(has.at.querySelector('a')?.getAttribute('href')).toBe('/shipments/run2')
  await has.leave()
})

it('module badges: the modules that are on stand in four groups, each under its own title', async () => {
  vi.useFakeTimers()
  const quiet = vi.spyOn(console, 'log').mockImplementation(() => {})
  const badges = document.body.appendChild(document.createElement('div'))
  badges.innerHTML = '<div><b>FOU</b><b>FIN</b><b>LOU</b><b>LIN</b></div>'
  const choice = badges.appendChild(document.createElement('div')) // THE TRIGGER: four buttons to choose from
  choice.innerHTML = ['FOU', 'FIN', 'LOU', 'LIN'].map(m => `<button>${m}</button>`).join('')
  const modules = (...on: string[]) => ({
    modules: ['LCM', 'CST', 'QIZ'].map(code => ({ code, name: `About ${code}`, enabled: on.includes(code) })),
  })
  server.answers['rpc.fn_modules_get'] = { error: { message: 'Down' } }
  const Split = () => (useModuleBadgeSplit(['/shipments', '/customs']), null)
  const part = await partOf(Split, {})
  await act(async () => vi.dynamicImportSettled()) // the drawing is fetched apart
  server.answers['rpc.fn_modules_get'] = modules('CST', 'LCM', 'QIZ')
  await act(async () => vi.advanceTimersByTimeAsync(1500)) // asked again by itself
  const words = () => [...badges.firstElementChild!.children].map(x => x.textContent)
  const four = ['LOGISTICS MODULESLOG', 'FOU', 'FIN', 'LOU', 'LIN']
  expect(words()).toEqual([...four, 'CUSTOMS MODULESCST', 'COMPLIANCE MODULESCMP', 'QIZ', 'FINANCE MODULESFNC', 'LCM'])
  expect(choice.textContent).toBe('FOUFINLOULIN')
  const red = [...badges.querySelectorAll<HTMLElement>('[data-byk-mb="b"]')].filter(x => x.style.borderWidth === '2px')
  expect(red.map(x => x.textContent)).toEqual(['LOG', 'CST', 'CMP', 'FNC'])
  const links = [...badges.querySelectorAll('a')].map(a => `${a.textContent} ${a.getAttribute('href')} ${a.title}`)
  expect(links).toEqual(['LOG /shipments Logistics', 'CST /customs Customs'])
  server.answers['rpc.fn_modules_get'] = modules('QIZ') // compliance works without Customs
  await act(async () => window.dispatchEvent(new Event('byk-modules-changed')))
  expect(words()).toEqual([...four, 'COMPLIANCE MODULESCMP', 'QIZ'])
  server.answers['rpc.fn_modules_get'] = { ...modules('CST', 'QIZ'), off: ['FOU'] } // FOU is off for this person
  await act(async () => window.dispatchEvent(new Event('byk-modules-changed')))
  const hidden = [...badges.querySelectorAll<HTMLElement>('b')].filter(x => x.style.display === 'none')
  expect(hidden.map(x => x.textContent)).toEqual(['FOU'])
  await part.leave()
  badges.remove()
  quiet.mockRestore()
  vi.useRealTimers()
})

it('every module badge has the same size, compliance badges too, in the side menu and in the settings', async () => {
  vi.useFakeTimers()
  const quiet = vi.spyOn(console, 'log').mockImplementation(() => {})
  const all = ['ICA', 'IDA', 'CST', 'LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'FNL']
  server.answers['rpc.fn_modules_get'] = { modules: all.map(code => ({ code, name: code, enabled: true })) }
  const Rows = () => {
    useModuleBadgeSplit()
    const four = ['FOU', 'FIN', 'LOU', 'LIN'].map(code => h(ModuleBadge, { key: code, code, color: '#129AF1' }))
    return h('div', null, h('div', null, four), h(System))
  }
  const part = await partOf(Rows, {})
  await act(async () => vi.dynamicImportSettled())
  await part.unfold()
  await act(async () => vi.advanceTimersByTimeAsync(500))
  const badges = [...document.querySelectorAll<HTMLElement>('span')].filter(x => /^[A-Z]{3}$/.test(x.textContent ?? ''))
  expect(badges).toHaveLength(2 * (7 + all.length)) // LOG, CMP and FNC too
  const sizes = new Set(badges.map(x => `${x.style.width} ${x.style.height} ${x.style.padding}`))
  const titles = [...document.querySelectorAll<HTMLElement>('[data-byk-mb="l"]')]
  expect(titles.map(x => x.style.textTransform)).toEqual(Array(8).fill('uppercase'))
  expect([...sizes]).toEqual(['60px 26px ', '42px  2px 0px'])
  await part.leave()
  quiet.mockRestore()
  vi.useRealTimers()
})
