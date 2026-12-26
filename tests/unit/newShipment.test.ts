// @vitest-environment jsdom
// The form of a new shipment: it finds the process, creates the shipment once, and starts it.
import { act } from 'react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import NewShipmentForm from '@/features/shipments/components/NewShipmentForm'
import { linesOf, newShipmentPage } from '@/features/shipments/goods'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const [L1, L2] = ['1', '2'].map(n => `00000000-0000-4000-8000-00000000000${n}`)
const NO = { error: { message: 'Not allowed' } }
const MODE = 'select[required]'
const count = () => server.calls.filter(c => c.on === 'rpc.fn_shipment_from_orders').length
const base = { order_date: '2026-12-01', description: null, uom: 'KG', approved: 100, allocated: 60, why: null }
const LINES = [
  {
    ...base,
    id: L1,
    order_no: 'PO-1',
    line_no: 1,
    item_code: 'YARN',
    available: 40,
    party: 'v1',
    party_name: 'Delta',
    incoterm: 'CIF',
  },
  {
    ...base,
    id: L2,
    order_no: 'PO-2',
    line_no: 3,
    item_code: 'DYE',
    available: 5,
    party: 'gone',
    party_name: null,
    incoterm: null,
  },
]
/** The queue of the database: of one kind of order, and only the lines that are asked for */
const queueOf = ({ value }: { value: unknown }) => {
  const { p } = value as { p: { kind: string; lines?: string[] } }
  const lines = LINES.filter(l => !p.lines || p.lines.includes(l.id))
  return { kind: p.kind, manager: true, total: lines.length, counts: {}, lines }
}
beforeEach(async () => {
  vi.clearAllMocks()
  const templates = [
    { id: 'shared', tenant_id: 'by', module_id: 'm1' },
    { id: 'own', tenant_id: 'c1', module_id: 'm1' },
  ]
  server = fakeDb(
    { templates, users: { tenant_id: 'c1' }, 'rpc.fn_shipment_from_orders': 'new', 'rpc.fn_order_queue': queueOf },
    { id: 'u1' },
  )
  backend.is = server.db
  page = await partOf(NewShipmentForm, { counterparties: [{ id: 'v1', name: 'Delta' }] })
  await soon()
  await page.type('FCL', MODE)
})
afterEach(() => page.leave())
/** The list of lines is asked for a moment later than the page */
async function soon() {
  await act(async () => new Promise(done => setTimeout(done, 50)))
}
/** Waits until the page says it, as long as a busy computer needs */
const says = (text: string) =>
  vi.waitFor(async () => {
    await soon()
    expect(page.text()).toContain(text)
  }, 4000)
const send = () =>
  act(async () => {
    page.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(done => setTimeout(done, 0))
  })
const sent = () => (server.last('rpc.fn_shipment_from_orders', 'call') as { p: Record<string, unknown> })?.p

it("takes the organization's own process, and opens the shipment", async () => {
  await page.press('LOU')
  // a container does not go by local transport
  expect((page.at.querySelector(MODE) as HTMLSelectElement).value).toBe('')
  await page.type('JMB', MODE)
  await page.press('ADD')
  await page.type('25', 'input[aria-label=QUANTITY]')
  await page.type('Two pallets', 'input[placeholder^="Brief"]')
  await page.type('2', 'input[type=number][max="9"]')
  await send()
  expect(sent()).toEqual({
    ...{ template_id: 'own', reference: '', mot_code: 'JMB', description: 'Two pallets', counterparty_id: 'v1' },
    ...{ port_of_loading: null, port_of_discharge: null, incoterm: 'CIF', bl_type: null, bl_originals: 2 },
    lines: [{ line_id: L1, qty: 25 }],
  })
  expect(router.push).toHaveBeenCalledWith('/shipments/new')
})

it('warns when an Incoterm made for loose cargo on a ship is chosen, and names the one to use', async () => {
  const warning = () => page.at.querySelector('[role=status]')?.textContent
  expect(warning()).toBeUndefined()
  await page.press('ADD')
  expect(warning()).toBe('CIF is made for loose cargo on board a ship. For containers, air and road use CIP.')
  await page.type('', MODE)
  expect(warning()).toBeUndefined()
})

it('says when there is no process, or when the shipment is refused: nothing of it is left to clear up', async () => {
  await page.press('ADD')
  server.answers.templates = []
  await send()
  expect(page.text()).toContain('There is no process for this module yet.')
  expect(count()).toBe(0)
  server.answers.templates = [{ id: 'own', tenant_id: 'c1', module_id: 'm1' }]
  server.answers['rpc.fn_shipment_from_orders'] = { error: { message: 'Only 10 of this line are left to ship' } }
  await send()
  expect(page.text()).toContain('ERROR: Only 10 of this line are left to ship')
  expect(router.push).not.toHaveBeenCalled()
  expect(page.button('CREATE SHIPMENT')?.disabled).toBe(false)
})

it('starts from no goods: nothing is created, and the page says what is missing', async () => {
  await send()
  expect(page.text()).toContain('Choose the goods of an approved order first')
  expect(count()).toBe(0)
})

it('takes several lines, takes one off again, keeps them abroad or at home, and forgets them the other way', async () => {
  await page.press('ADD')
  await page.press('ADD')
  expect(page.text()).toContain('PO-1 / 1 · YARN')
  expect(page.button('ADD')).toBeFalsy()
  await page.press('REMOVE')
  expect(page.at.querySelectorAll('input[aria-label=QUANTITY]')).toHaveLength(1)
  await page.press('LOU')
  await soon()
  expect(page.button('REMOVE')).toBeTruthy()
  expect((server.last('rpc.fn_order_queue', 'call') as { p: { kind: string } }).p.kind).toBe('SO')
  await page.press('FIN')
  expect(page.button('REMOVE')).toBeFalsy()
  await soon()
  expect((server.last('rpc.fn_order_queue', 'call') as { p: { kind: string } }).p.kind).toBe('PO')
})

it('brings the lines along that were ticked on APPROVED ORDERS', async () => {
  await page.leave()
  const ticked = new URL(newShipmentPage('PO', [L2]), 'https://e.example').searchParams
  const start = { kind: 'PO' as const, lines: linesOf(ticked.get('lines')) }
  page = await partOf(NewShipmentForm, { counterparties: [{ id: 'v1', name: 'Delta' }], start })
  await soon()
  expect(page.text()).toContain('PO-2 / 3 · DYE')
  await page.type('LCL', MODE)
  await send()
  expect(sent().lines).toEqual([{ line_id: L2, qty: 5 }])
  expect(linesOf(['x'])).toEqual([])
  expect(linesOf(`${L1},x,${L1}`)).toEqual([L1])
  await page.leave()
  server.answers['rpc.fn_order_queue'] = NO
  page = await partOf(NewShipmentForm, { counterparties: [], start })
  await soon()
  expect(page.text()).toContain('ERROR: Not allowed')
})

it('says when nothing is free, when nothing is found, or when the list cannot be read', async () => {
  const none = { total: 0, counts: {}, lines: [] }
  server.answers['rpc.fn_order_queue'] = { ...none, kind: 'PO' }
  await page.press('FIN')
  await says('No material of an approved purchase order is free.')
  server.answers['rpc.fn_order_queue'] = NO
  await page.press('LOU')
  await says('Not allowed')
  server.answers['rpc.fn_order_queue'] = { ...none, kind: 'SO', total: 200, lines: LINES }
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('These are the first 100 lines')
})
