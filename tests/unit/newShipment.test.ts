// @vitest-environment jsdom
// The form of a new shipment: it finds the process, creates the shipment once, and starts it.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NewShipmentForm from '@/features/shipments/components/NewShipmentForm'
import { AskedGoods } from '@/features/shipments/components/portal/AskedGoods'
import { AskToShip } from '@/features/shipments/components/portal/AskToShip'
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
const count = () => server.calls.filter(c => c.on === 'rpc.fn_shipment_from_orders').length
const parties = [
  { id: 'v1', name: 'Delta', orders: 2, lines: 2 },
  { id: 'v2', name: 'Nile Dyes', orders: 1, lines: 1 },
]
const choices = { PO: { may: true, parties }, SO: { may: true, parties } }
const PARTY = 'select:not([required])'
const base = { order_date: '2026-12-01', description: null, uom: 'KG', approved: 100, allocated: 60, why: null }
const LINES = [
  {
    ...base,
    id: L1,
    order_id: 'o1',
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
    order_id: 'o2',
    order_no: 'PO-2',
    line_no: 3,
    item_code: 'DYE',
    available: 5,
    party: 'v1',
    party_name: 'Delta',
    incoterm: null,
  },
]
/** The queue of the database: of one kind of order, and only the lines that are asked for */
const queueOf = ({ value }: { value: unknown }) => {
  const { p } = value as { p: { kind: string; lines?: string[]; order?: string } }
  const lines = LINES.filter(l => (!p.lines || p.lines.includes(l.id)) && (!p.order || p.order === l.order_id))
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
  page = await partOf(NewShipmentForm, { choices })
  await page.type('v1', PARTY)
  await soon()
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

it('asks for the own site when the sites are not all in the same area, and follows its answer', async () => {
  await page.leave()
  const sites = [
    { id: 's1', name: 'Mill', area: 'DOMESTIC' },
    { id: 's2', name: 'Zone hall', area: 'FREE_ZONE' },
  ]
  // seen from the hall in the zone, the same customer is on the other side of the customs border
  const seen = (foreign: boolean) => ({ may: true, parties: parties.map(p => ({ ...p, foreign })) })
  server.answers['rpc.fn_shipment_start_choices'] = { PO: seen(true), SO: seen(true), sites }
  page = await partOf(NewShipmentForm, { choices: { PO: seen(false), SO: seen(false), sites } })
  await page.type('v1', 'select[aria-label="CUSTOMER *"]')
  await soon()
  await page.press('ADD')
  await send()
  expect(page.text()).toContain('Choose your own site first')
  await page.type('s2', 'select[aria-label="YOUR OWN SITE *"]')
  await soon()
  expect(server.last('rpc.fn_shipment_start_choices', 'call')).toEqual({ p_site: 's2' })
  await send()
  expect(sent()).toMatchObject({ own_site: 's2', counterparty_id: 'v1' })
})

it("takes the organization's own process, and opens the shipment", async () => {
  await page.press('LOU')
  await page.type('v1', PARTY)
  await soon()
  // the Logistics team chooses the mode of transport and the ports afterwards, in THE PLAN
  expect(page.text()).toContain('Next comes THE PLAN')
  await page.press('ADD')
  await page.type('25', 'input[aria-label=QUANTITY]')
  await page.type('Two pallets', 'input[placeholder^="Brief"]')
  await send()
  expect(sent()).toEqual({
    ...{ template_id: 'own', reference: '', description: 'Two pallets', counterparty_id: 'v1' },
    ...{ incoterm: 'CIF', trade_capacity: null, own_site: null },
    lines: [{ line_id: L1, qty: 25 }],
  })
  expect(router.push).toHaveBeenCalledWith('/shipments/new')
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
  expect(page.button('CREATE SHIPPING REQUEST')?.disabled).toBe(false)
})

it('starts from no goods: nothing is created, and the page says what is missing', async () => {
  await send()
  expect(page.text()).toContain('Choose the goods of an approved order first')
  await page.type('', PARTY)
  await send()
  expect(page.text()).toContain('Choose the customer first')
  await page.press('FIN')
  await send()
  expect(page.text()).toContain('Choose the vendor first')
  expect(count()).toBe(0)
})

it('takes several lines, takes one off again, and forgets them for another kind of shipment', async () => {
  await page.press('ADD')
  await page.press('ADD')
  expect(page.text()).toContain('PO-1 / 1 · YARN')
  expect(page.button('ADD')).toBeFalsy()
  await page.press('REMOVE')
  expect(page.at.querySelectorAll('input[aria-label=QUANTITY]')).toHaveLength(1)
  expect((server.last('rpc.fn_order_queue', 'call') as { p: { kind: string } }).p.kind).toBe('SO')
  await page.press('FIN')
  expect(page.button('REMOVE')).toBeFalsy()
  // another way of shipping starts with whom
  expect(page.at.querySelector('input[type=search]')).toBeNull()
  await page.type('v2', PARTY)
  await soon()
  expect((server.last('rpc.fn_order_queue', 'call') as { p: { kind: string } }).p.kind).toBe('PO')
})

it('brings the lines along that were ticked on APPROVED ORDERS', async () => {
  await page.leave()
  const ticked = new URL(newShipmentPage('PO', [L2]), 'https://e.example').searchParams
  const start = { kind: 'PO' as const, lines: linesOf(ticked.get('lines')) }
  page = await partOf(NewShipmentForm, { choices, start })
  await soon()
  expect(page.text()).toContain('PO-2 / 3 · DYE')
  await send()
  expect(sent().lines).toEqual([{ line_id: L2, qty: 5 }])
  expect(linesOf(['x'])).toEqual([])
  expect(linesOf(`${L1},x,${L1}`)).toEqual([L1])
  await page.leave()
  server.answers['rpc.fn_order_queue'] = NO
  page = await partOf(NewShipmentForm, { choices, start })
  await soon()
  expect(page.text()).toContain('ERROR: Not allowed')
})

it('says when nothing is free, when nothing is found, or when the list cannot be read', async () => {
  const none = { total: 0, counts: {}, lines: [] }
  server.answers['rpc.fn_order_queue'] = { ...none, kind: 'PO' }
  await page.press('FIN')
  await page.type('v1', PARTY)
  await says('No material of an approved purchase order is free.')
  server.answers['rpc.fn_order_queue'] = NO
  await page.press('LOU')
  await page.type('v1', PARTY)
  await says('Not allowed')
  server.answers['rpc.fn_order_queue'] = { ...none, kind: 'SO', total: 200, lines: LINES }
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('These are the first 100 lines')
})

it('takes a whole order at once, also the lines that the list does not show', async () => {
  const third = {
    ...LINES[0],
    id: '00000000-0000-4000-8000-000000000003',
    line_no: 2,
    item_code: 'THREAD',
    available: 7,
  }
  server.answers['rpc.fn_order_queue'] = ({ value }: { value: unknown }) => {
    const { p } = value as { p: { order?: string; page?: number } }
    if (!p.order) return { ...queueOf({ value }), lines: LINES }
    return { kind: 'SO', manager: true, total: 2, counts: {}, lines: p.page === 1 ? [LINES[0]] : [third] }
  }
  await page.press('ADD')
  await page.type('25', 'input[aria-label=QUANTITY]')
  expect(page.text()).toContain('PARTIAL')
  const whole = page.at.querySelector<HTMLButtonElement>('button[title="ADD WHOLE ORDER PO-2"]')
  expect(whole).toBeTruthy()
  await page.press('REMOVE')
  await act(async () => page.at.querySelector<HTMLButtonElement>('button[title="ADD WHOLE ORDER PO-1"]')?.click())
  await soon()
  expect(page.text()).toContain('ORDERS: 1 · GOODS: 2')
  expect(page.text()).not.toContain('PARTIAL')
  await send()
  expect(sent().lines).toEqual([
    { line_id: L1, qty: 40 },
    { line_id: third.id, qty: 7 },
  ])
  server.answers['rpc.fn_order_queue'] = NO
  await act(async () => page.at.querySelector<HTMLButtonElement>('button[title="ADD WHOLE ORDER PO-2"]')?.click())
  await soon()
  expect(page.text()).toContain('Not allowed')
})

it('lists the foreign vendors or customers for abroad and the local ones for at home, never both', async () => {
  await page.leave()
  const both = [
    { ...parties[0], foreign: true },
    { ...parties[1], foreign: false },
  ]
  const of = { PO: { may: true, parties: both }, SO: { may: true, parties: both } }
  page = await partOf(NewShipmentForm, { choices: of })
  const names = () => page.at.querySelector(PARTY)?.textContent
  expect(names()).toContain('Delta')
  expect(names()).not.toContain('Nile Dyes')
  await page.type('v1', PARTY)
  await page.press('LOU')
  expect(names()).toContain('Nile Dyes')
  expect(names()).not.toContain('Delta')
  expect(page.at.querySelector<HTMLSelectElement>(PARTY)?.value).toBe('')
  // ticked goods of a local vendor open the kind of shipment at home
  await page.leave()
  server.answers['rpc.fn_order_queue'] = {
    ...{ kind: 'PO', manager: true, total: 1, counts: {} },
    lines: [{ ...LINES[1], party: 'v2', party_name: 'Nile Dyes' }],
  }
  page = await partOf(NewShipmentForm, { choices: of, start: { kind: 'PO', lines: [L2] } })
  await soon()
  expect(page.at.querySelector<HTMLSelectElement>(PARTY)?.value).toBe('v2')
  expect(names()).not.toContain('Delta')
})

it('forgets the goods with another vendor, and takes only one along', async () => {
  await page.press('ADD')
  await page.type('v2', PARTY)
  expect(page.button('REMOVE')).toBeFalsy()
  await soon()
  expect((server.last('rpc.fn_order_queue', 'call') as { p: { party: string } }).p.party).toBe('v2')
  await page.leave()
  server.answers['rpc.fn_order_queue'] = {
    ...{ kind: 'PO', manager: true, total: 2, counts: {} },
    lines: [LINES[0], { ...LINES[1], party: 'v2', party_name: 'Nile Dyes' }],
  }
  page = await partOf(NewShipmentForm, { choices, start: { kind: 'PO', lines: [L1, L2] } })
  await soon()
  expect(page.text()).toContain('A shipping request has one vendor only: the goods of Delta were taken along.')
  expect(page.at.querySelectorAll('input[aria-label=QUANTITY]')).toHaveLength(1)
})

it('shows each team its own shipments: Purchasing FIN and LIN, Sales FOU and LOU, others none', async () => {
  const none = { may: false, parties: [] }
  const shown = async (own: typeof choices | null) => {
    await page.leave()
    page = await partOf(NewShipmentForm, { choices: own, start: { kind: 'SO', lines: [] } })
    return ['FOU', 'FIN', 'LOU', 'LIN'].filter(m => page.button(m))
  }
  expect(await shown({ ...choices, SO: none })).toEqual(['FIN', 'LIN'])
  expect(await shown({ ...choices, PO: none })).toEqual(['FOU', 'LOU'])
  expect(await shown({ PO: { may: true, parties: [] }, SO: none })).toEqual(['FIN', 'LIN'])
  expect(page.text()).toContain('No material of an approved purchase order is free.')
  expect(await shown({ PO: none, SO: none })).toEqual([])
  expect(page.text()).toContain('Ask one of them or your Logistics Manager.')
  expect(await shown(null)).toEqual([])
})

// ---- the other side (docs/adr/0044)
describe('a vendor or customer asks for goods of orders issued to it', () => {
  const issuers = [{ id: 'n1', name: 'Nile Foods', orders: 2, lines: 2 }]
  const theirs = { PO: { may: true, parties: issuers }, SO: { may: false, parties: [] } }
  const asked = () => (server.last('rpc.fn_issued_request', 'call') as { p: Record<string, unknown> })?.p
  beforeEach(async () => {
    await page.leave()
    server.answers['rpc.fn_issued_queue'] = queueOf
    server.answers['rpc.fn_issued_request'] = 'asked'
    page = await partOf(NewShipmentForm, { choices: theirs, issued: true })
  })

  it('only the kinds of shipment of its orders, only these orders, and the Incoterm stays', async () => {
    expect(page.button('FOU')).toBeFalsy()
    expect(page.text()).toContain('You see only the purchase orders issued to your organization.')
    await send()
    expect(page.text()).toContain('Choose the organization that issued the orders first')
    await page.type('n1', PARTY)
    await says('PO-1')
    await page.press('ADD WHOLE ORDER')
    await vi.waitFor(() => expect(page.at.querySelector<HTMLSelectElement>('select[disabled]')?.value).toBe('CIF'))
    await send()
    expect(asked()).toEqual({
      ...{ issuer: 'n1', module: 'FIN', description: null },
      lines: [{ line_id: L1, qty: 40 }],
    })
    expect(server.calls.filter(c => c.on === 'rpc.fn_shipment_from_orders')).toHaveLength(0)
    expect(router.push).toHaveBeenCalledWith('/shipments/asked')
  })

  it('says when there is nothing to ask for', async () => {
    await page.leave()
    page = await partOf(NewShipmentForm, { choices: { PO: theirs.SO, SO: theirs.SO }, issued: true })
    expect(page.text()).toContain('There is no approved order issued to your organization')
    expect(page.button('CREATE SHIPPING REQUEST')).toBeFalsy()
  })

  it('stands in the portal only when goods are free, and the goods asked for are shown', async () => {
    await page.leave()
    page = await partOf(AskToShip, { choices: theirs })
    expect(page.text()).toContain('Purchase orders: 2')
    expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/portal/requests/new')
    await page.leave()
    page = await partOf(AskToShip, { choices: { PO: theirs.SO, SO: theirs.SO } })
    expect(page.text()).toBe('')
    await page.leave()
    const good = { id: 'g', order_no: 'PO-1', line_no: 1, item_code: 'YARN', description: 'Cotton', uom: 'KG', qty: 40 }
    page = await partOf(AskedGoods, { goods: [good] })
    expect(page.text()).toContain('PO-1 / 1')
    expect(page.text()).toContain('YARN · Cotton')
    expect(page.text()).toContain('40 KG')
  })
})

// ---- the invoice and the packing list are read, not kept (docs/adr/0063)
describe('the papers of the goods', () => {
  const asked = vi.fn()
  /** The server answers with what the AI found, or refuses */
  const reads = (answer: object, status = 200) => {
    asked.mockReset().mockImplementation(async () => Response.json(answer, { status }))
    vi.stubGlobal('fetch', asked)
  }
  const upload = async (name: string, file: File) => {
    const box = page.at.querySelector<HTMLInputElement>(`input[type=file][aria-label="${name}"]`)!
    Object.defineProperty(box, 'files', { value: [file], configurable: true })
    await act(async () => {
      box.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  const inbound = async () => {
    await page.press('LIN')
    await page.press('FIN')
    await page.type('v1', PARTY)
    await soon()
    await page.press('ADD')
  }
  const file = new File(['yarn 45 kgs'], 'invoice.txt')
  const body = () => JSON.parse(asked.mock.lastCall?.[1].body)
  afterEach(() => vi.unstubAllGlobals())

  it('are asked of Purchasing and of Sales, each beside its own order', async () => {
    await inbound()
    expect(page.text()).toContain('and with the purchase order.')
    const rows = [{ line: 1, name: 'Yarn', qty: 45, uom: 'KGS', same_unit: true }]
    reads({ ok: true, found: { rows } })
    await upload('UPLOAD THE INVOICE', file)
    await says('invoice.txt')
    expect(body()).toMatchObject({ kind: 'PO' })
    // the same organization as a customer: what was read of it as a vendor is not shown
    await page.press('FOU')
    await page.type('v1', PARTY)
    await soon()
    expect(page.text()).toContain('and with the sales order.')
    expect(page.text()).not.toContain('invoice.txt')
    await upload('UPLOAD THE INVOICE', file)
    await says('invoice.txt')
    expect(body()).toMatchObject({ kind: 'SO' })
  })

  it('the invoice stands beside the entered quantity and the order, and its quantities can be taken', async () => {
    await inbound()
    const rows = [
      { line: 1, name: 'Yarn', qty: 30, uom: 'KGS', same_unit: true },
      { line: 2, name: 'Dye', qty: 5, uom: 'KGS', same_unit: true },
    ]
    reads({ ok: true, found: { rows } })
    await upload('UPLOAD THE INVOICE', file)
    await says('The invoice has less')
    expect(asked.mock.lastCall?.[0]).toBe('/api/shipments/read-paper')
    // the AI gets the names of the order lines, never their quantities
    expect(body()).toMatchObject({ paper: 'INVOICE', fileName: 'invoice.txt', text: 'yarn 45 kgs' })
    expect(body().lines).toEqual(['PO-1 / 1 · YARN · KG', 'PO-2 / 3 · DYE · KG'])
    expect(page.text()).toContain('On the invoice, not entered')
    await page.press('TAKE THE QUANTITIES OF THE INVOICE')
    await says('The invoice and the entered quantities are the same.')
    await send()
    expect(sent()).toMatchObject({
      lines: [
        { line_id: L1, qty: 30 },
        { line_id: L2, qty: 5 },
      ],
    })
    expect(sent()).not.toHaveProperty('cargo')
  })

  it('weight and volume of the packing list are corrected and go with the request', async () => {
    await inbound()
    reads({ ok: true, found: { rows: [], total: { packages: 4, gross_weight: 120.5, volume: 1.8 } } })
    await upload('UPLOAD THE PACKING LIST', new File(['4 cartons'], 'packing.txt'))
    await says('GROSS WEIGHT (KGM)')
    expect(body()).toMatchObject({ paper: 'PACKING_LIST', lines: [] })
    expect(page.text()).toContain('Not found on the packing list')
    const boxOf = (label: string) =>
      [...page.at.querySelectorAll('label')].find(l => l.textContent?.startsWith(label))!.querySelector('input')!
    boxOf('VOLUME (CBM)').id = 'volume'
    await page.type('2.1', '#volume')
    await send()
    expect(sent()).toMatchObject({ cargo: { packages: 4, gross_kg: 120.5, volume_m3: 2.1 } })
    // with another vendor nothing was read yet
    await page.type('v2', PARTY)
    await soon()
    expect(page.text()).not.toContain('GROSS WEIGHT (KGM)')
  })

  it('say why they could not be read', async () => {
    await inbound()
    reads({ ok: false, error: 'The AI limit of this month is reached' }, 502)
    await upload('UPLOAD THE INVOICE', file)
    await says('The AI limit of this month is reached')
    reads({ ok: true, found: { rows: [] } })
    await upload('UPLOAD THE INVOICE', file)
    await says('No goods of an invoice were found in this file.')
    await upload('UPLOAD THE PACKING LIST', file)
    await says('No weight and no volume were found in this file.')
    await upload('UPLOAD THE PACKING LIST', new File(['  '], 'packing.txt'))
    await says('The file looks empty')
  })
})
