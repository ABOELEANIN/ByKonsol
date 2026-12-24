// @vitest-environment jsdom
// The window of a port on My MAP, the SESSIONS screen and the TRUCK ROUTE screen.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SessionsClient from '@/features/admin/components/SessionsClient'
import { PortPanel } from '@/features/my-map/components/overlays/PortPanel'
import TruckRouteClient from '@/features/my-map/components/TruckRouteClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))
vi.mock('@/features/my-map/lib/placeNames', () => ({ usePlaceNames: () => (_: string, name: string) => name }))

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

type Port = Parameters<typeof PortPanel>[0]
it('port window: what is known, the other side of a border, zooming in and closing', async () => {
  const does = { setPortInfo: vi.fn(), setPortCu: vi.fn(), setCargoSel: vi.fn(), setCloseUp: vi.fn() }
  const markPort = vi.fn()
  const show = (info: object, narrow = false) =>
    ({ m: { ...does, narrow, home: { cc: 'EG' }, w3Ref: { current: { markPort } } }, info }) as unknown as Port
  const airport = { code: 'CAI', name: 'Cairo', kind: 'A', lat: 30.1, lon: 31.4 }
  const part = await partOf(PortPanel, show({ p: airport, d: null }))
  for (const words of ['IATA codeCAI', 'CountryEgypt (EG)', '30.1000° N, 31.4000° E', 'Loading…'])
    expect(part.text()).toContain(words)
  expect(part.text()).not.toContain('UN/LOCODE')
  const known = {
    unl: 'EGCAI',
    iata: 'CAI',
    icao: 'HECA',
    cc: 'EG',
    city: 'Cairo',
    types: 'Airport',
    size: 'large_airport',
  }
  await part.show(show({ p: airport, d: { ...known, svc: ['afr'], lat: null, lon: null } }, true))
  for (const words of ['UN/LOCODEEGCAI', 'ICAO codeHECA', 'SizeLarge', 'Air freight'])
    expect(part.text()).toContain(words)
  await part.press('Zoom in here')
  expect(does.setPortCu).toHaveBeenLastCalledWith({
    code: 'CAI',
    unl: 'EGCAI',
    kind: 'AIRPORT',
    pin: 'A',
    country: 'EG',
    name: 'Cairo',
    twin: undefined,
  })
  expect(does.setCloseUp).toHaveBeenLastCalledWith({ type: 'place', key: 'pin:CAI' })
  await part.press('Close')
  expect(does.setPortInfo).toHaveBeenLastCalledWith(null)
  expect(markPort).toHaveBeenLastCalledWith(null)
  const border = {
    code: 'EGRAF',
    name: 'Rafah',
    kind: 'B',
    lat: null,
    lon: null,
    nb: { code: 'PSRAF', cc: 'PS', name: 'Rafah PS' },
  }
  await part.show(show({ p: border, d: { cc: 'EG' } }))
  expect(part.text()).toContain('EGRAF ⇄ PSRAF')
  expect(part.text()).toContain('Rafah PS')
  expect(part.text()).toContain('Loading…') // of the other side
  expect(part.button('Zoom in here')).toBeUndefined()
  await part.show(
    show({ p: border, d: { cc: 'EG', lat: 31, lon: 34 }, d2: { cc: 'PS', lat: '31.2', lon: '34.2', city: 'Rafah' } }),
  )
  expect(part.text()).toContain('31.2000° N, 34.2000° E')
  await part.press('Zoom in here')
  expect(does.setPortCu.mock.lastCall?.[0].twin).toBe('TWIN|EG|PS|Rafah PS|PSRAF')
  await part.leave()
})

it('sessions: not known is not "nobody"; details of a person, and signing them out everywhere', async () => {
  server.answers['rpc.fn_session_admin_list'] = NO
  const part = await partOf(SessionsClient, { isSuperAdmin: true })
  expect(part.text()).toContain('USERS SIGNED IN—')
  expect(part.text()).not.toContain('Nobody is signed in')
  expect(part.text()).not.toContain('No forced sign-outs.')
  const user = (id: string, more: object = {}) => ({
    ...{
      user_id: id,
      full_name: `Name ${id}`,
      username: id,
      email: null,
      portal_role: 'logistics_manager',
      company: null,
    },
    ...{ mobile: 0, browser: 0, signins: 0, last_seen: null, kicks_7d: 0, sessions: [], ...more },
  })
  const open = [
    {
      session_id: 's1',
      device: 'mobile',
      user_agent: 'iPhone Safari/1',
      ip: '10.0.0.1',
      started_at: '2026-12-01',
      last_seen: '2026-12-01',
    },
    {
      session_id: 's2',
      device: 'browser',
      user_agent: null,
      ip: null,
      started_at: '2026-12-01',
      last_seen: '2026-12-01',
    },
  ]
  server.answers['rpc.fn_session_admin_list'] = {
    users: [user('mona', { mobile: 1, browser: 1, kicks_7d: 2, sessions: open }), user('omar')],
    events: [
      { full_name: null, reason: 'limit', device: 'mobile', signal: null, ended_at: '2026-12-01' },
      { full_name: 'Bot', reason: 'bot', device: 'browser', signal: 'webdriver', ended_at: null },
    ],
    limits: { enabled: true, max_mobile: 1, max_browser: 3, bot_check: false },
  }
  await part.press('TRY AGAIN')
  for (const words of [
    'USERS SIGNED IN1',
    'Name mona',
    '2 ⚠',
    'One sign-in too many',
    'webdriver',
    'AI agent check off',
    'CHANGE IN SUPER',
  ])
    expect(part.text()).toContain(words)
  expect(part.text()).not.toContain('Name omar')
  await part.press('DETAILS')
  expect(part.text()).toContain('Safari · iOS')
  expect(part.text()).toContain('10.0.0.1')
  await part.press('HIDE')
  await part.type('nobody like this')
  expect(part.text()).toContain('No users found.')
  await part.type('')
  await part.press('Only users signed in now')
  expect(part.text()).toContain('Name omar')
  await part.press('END ALL SESSIONS')
  await part.press('CANCEL')
  await part.press('END ALL SESSIONS')
  server.answers['rpc.fn_session_admin_end'] = NO
  await part.press('CONFIRM')
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_session_admin_end'] = 2
  await part.press('END ALL SESSIONS')
  await part.press('CONFIRM')
  expect(server.last('rpc.fn_session_admin_end', 'call')).toEqual({ p_user: 'mona' })
  expect(part.text()).toContain('All sessions ended')
  server.answers['rpc.fn_session_admin_list'] = { users: [], events: [] }
  await part.press('Only users signed in now')
  await part.press('REFRESH')
  expect(part.text()).toContain('Nobody is signed in right now.')
  expect(part.text()).toContain('No forced sign-outs.')
  await part.leave()
})

it('truck route: two words can be typed for a place, and a distance goes when what it was for changes', async () => {
  server.answers['rpc.fn_truck_shipments'] = [
    { id: 's1', reference: 'LIN-1', module_code: 'LIN', from_code: 'EGPSD', to_code: null },
  ]
  server.answers['rpc.fn_unlocode_search'] = [
    { code: 'EGPSD', name: 'Port Said' },
    { unl_code: 'EGPSE', unl_name: 'Port Said East' },
  ]
  const sent = vi.fn()
  let answer: object = { error: 'No coordinates for X' }
  let arrive: null | ((_: unknown) => void) = null
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    sent(JSON.parse(init.body))
    if (arrive) await new Promise(done => (arrive = done))
    return { ok: !('error' in answer), json: async () => answer }
  })
  const part = await partOf(TruckRouteClient, { companyName: 'Bakery' })
  await part.unfold()
  const [from, to] = [...part.at.querySelectorAll<HTMLInputElement>('input[list]')]
  from.id = 'from'
  to.id = 'to'
  await part.press('CALCULATE ROUTE')
  expect(part.text()).toContain('Pick a FROM and a TO place')
  await part.type('s1', 'select')
  expect([from.value, to.value]).toEqual(['EGPSD', ''])
  await part.type('port said', '#from')
  expect(from.value).toBe('PORT SAID')
  expect(server.last('rpc.fn_unlocode_search', 'call')).toEqual({ p_q: 'port said', p_limit: 20 })
  expect([...part.at.querySelectorAll('datalist option')].map(o => o.textContent)).toEqual([
    'EGPSD · Port Said',
    'EGPSE · Port Said East',
  ])
  await part.type('EGPSD · Port Said', '#from')
  await part.type('30.04, 31.23', '#to')
  await part.press('CALCULATE ROUTE')
  expect(sent.mock.lastCall?.[0]).toMatchObject({ from: 'EGPSD', to: '30.04,31.23', weight_t: '40', hazmat: false })
  expect(part.text()).toContain('No coordinates for X')
  answer = {
    km: 1234.5,
    minutes: 125,
    has_toll: true,
    has_highway: true,
    has_ferry: false,
    from: { code: 'EGPSD', name: 'Port Said' },
  }
  await part.press('CALCULATE ROUTE')
  for (const words of ['1,234.5 km', '2 h 05 min', 'TOLL ROAD', 'EGPSD · Port Said →'])
    expect(part.text()).toContain(words)
  expect(part.text()).not.toContain('FERRY')
  await part.type('30.05,31.23', '#to')
  expect(part.text()).not.toContain('1,234.5 km')
  arrive = () => {}
  await part.press('CALCULATE ROUTE')
  await part.type('29,31', '#to') // the answer is for the place typed before
  await act(async () => arrive!(null))
  expect(part.text()).not.toContain('1,234.5 km')
  expect(part.button('CALCULATE ROUTE')?.disabled).toBe(false)
  await part.leave()
})
