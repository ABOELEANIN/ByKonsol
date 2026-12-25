// @vitest-environment jsdom
// My MAP: the ports of loading, discharge and filing of the chosen shipment, with their signs on the globe and the flat map.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useShipPorts } from '@/features/my-map/components/state/useShipPorts'
import { shipPortLabel, shipPortsOf, signsHtml } from '@/features/my-map/lib/shipPorts'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const row = (role: string, code: string, lat: number | null = 31) => ({
  role,
  code,
  name: `Port ${code}`,
  lat,
  lon: 30,
})
const ROWS = [row('POL', 'DEHAM'), row('VIA', 'GRPIR'), row('POD', 'EGSOK'), row('POF', 'EGSOK'), row('POF', 'EGCAI')]

it('every place has one mark with all it is for the shipment; ports in between have none', () => {
  const ports = shipPortsOf(ROWS)
  expect(ports.map(shipPortLabel)).toEqual(['POL · DEHAM', 'POD + POF · EGSOK', 'POF · EGCAI'])
  expect(signsHtml(ports[1])).toMatch(/pin-port-of-discharge.*rotate\(-25deg\).*pin-port-of-filing.*rotate\(25deg\)/)
  expect(signsHtml(ports[0])).toContain('rotate(0deg)')
})

it('a place that is not known on the map, or told twice, gives no second mark', () => {
  expect(shipPortsOf(null)).toEqual([])
  expect(shipPortsOf([row('POL', 'X', null), row('POF', 'EGCAI'), row('POF', 'EGCAI')])).toMatchObject([
    { code: 'EGCAI', roles: ['POF'] },
  ])
  expect(shipPortsOf([{ ...row('POD', 'EGALY'), name: null }])[0].name).toBe('EGALY')
})

type In = Parameters<typeof useShipPorts>[0]
let server: ReturnType<typeof fakeDb>
let page: { show: (next: { ships: In['ships'] }) => Promise<void>; leave: () => Promise<void> }
const on = vi.fn()
const off = vi.fn()
const source = { setShipPorts: vi.fn() }
const setErr = vi.fn()
const settle = () => act(() => new Promise(done => setTimeout(done)))
const ship = (id: string, is_sample = false) => ({ id, is_sample }) as In['ships'][number]
function Signs({ ships }: { ships: In['ships'] }) {
  const refs = { w3Ref: { current: source }, mapRef: { current: {} } } as unknown as Pick<In, 'w3Ref' | 'mapRef'>
  const db = server.db as unknown as In['supabase']
  useShipPorts({ supabase: db, setErr, ships, w3Ready: true, mapReady: true, ...refs })
  return null
}
const marked = () => (source.setShipPorts.mock.lastCall?.[0] as { code: string }[]).map(p => p.code)

beforeEach(() => {
  server = fakeDb({ 'rpc.fn_shipment_places': ROWS })
  const auth = { getSession: async () => ({ data: { session: null } }) }
  Object.assign(server.db, { auth })
  const marker = (at: unknown, options: unknown) => {
    const self = { bindTooltip: () => self, addTo: () => (on(at, options), self), remove: off }
    return self
  }
  Object.assign(window, { L: { marker, divIcon: (o: object) => o } })
})
afterEach(async () => {
  await page?.leave()
  vi.clearAllMocks()
})

it('one chosen shipment has its signs on both maps, and they go with the choice', async () => {
  page = await partOf(Signs, { ships: [ship('s1')] })
  await settle()
  expect(server.last('rpc.fn_shipment_places', 'call')).toEqual({ p_shipment: 's1' })
  expect(marked()).toEqual(['DEHAM', 'EGSOK', 'EGCAI'])
  expect(on).toHaveBeenCalledTimes(3)
  expect(on.mock.calls[0]).toMatchObject([[31, 30], { title: 'Port DEHAM (DEHAM)', icon: { iconAnchor: [17, 34] } }])
  await page.show({ ships: [ship('s1'), ship('s2')] })
  expect(marked()).toEqual([])
  expect(off).toHaveBeenCalledTimes(3)
})

it('an example shipment asks nothing; ports that cannot be read say why', async () => {
  page = await partOf(Signs, { ships: [ship('s1', true)] })
  await settle()
  expect(marked()).toEqual([])
  expect(setErr).not.toHaveBeenCalled()
  server.answers['rpc.fn_shipment_places'] = { error: { message: 'Not allowed' } }
  await page.show({ ships: [ship('s2')] })
  await settle()
  expect(setErr).toHaveBeenCalledWith('Not allowed')
  expect(marked()).toEqual([])
})
