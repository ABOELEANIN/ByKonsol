// @vitest-environment jsdom
// Release 29 as a person uses it: the quantities of an order, bills beside the contract, price history, the file of a shipment.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, refresh } = vi.hoisted(() => ({ client: { db: {} as object }, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/x' }))
import { ContractsClient } from '@/features/contracts'
import { LandedClient } from '@/features/landed'
import { billGap, billSteps, type Bill } from '@/features/landed/lib/bills'
import { OrderQuantities } from '@/features/orders/components/OrderQuantities'
import { inStock, whyUnknown, type ProgressLine } from '@/features/orders/lib/quantities'
import { FileCard, type ShipmentFile } from '@/features/shipments/detail'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<never>>>
afterEach(() => page?.leave())
const NO = { error: { message: 'Not allowed' } }
const serve = (answers: Record<string, unknown>) => {
  server = fakeDb(answers)
  client.db = server.db
}
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown>
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

describe('the quantities of an order', () => {
  const L: ProgressLine = {
    ...{ id: 'l1', line_no: 1, item_code: 'YARN', description: 'Cotton yarn', uom: 'KG', ordered: 100, confirmed: 60 },
    ...{ next_delivery: '2027-01-05', shipped: 90, to_ship: 10, on_the_way: 20, received: 65, rejected: 4, short: 5 },
    ...{ billed: 110, billed_too_much: 10, shared: false, unit_unknown: false },
    confirmations: [
      { id: 'c1', qty: 60, delivery_on: '2027-01-05', reference: 'OC-1', note: null, withdrawn: null },
      { id: 'c2', qty: 30, delivery_on: '2027-01-20', reference: 'OC-2', note: null, withdrawn: 'Changed' },
    ],
    shipments: [{ id: 's1', reference: 'IMP-1', status: 'PENDING', qty: 90 }],
    made_for: [{ so_line_id: 'x1', order_no: 'SO-1', line_no: 1, item_code: 'SHIRT', qty: 70, used: 20 }],
  }
  const unknown = { ...L, id: 'l2', line_no: 2, received: null, short: null, rejected: null, shared: true }
  const SOLD = { id: 'x2', order_no: 'SO-2', line_no: 3, item_code: 'DRESS', qty: 400, uom: 'PCS' }
  const P = {
    order_no: 'PO-1',
    open: true,
    sold: [SOLD],
    lines: [L, unknown],
    shipments: [{ id: 's1', reference: 'IMP-1' }],
  }
  const open = async (answers: object = {}) => {
    serve({ 'rpc.fn_order_progress': P, ...answers })
    const props = { db: server.db, order: 'o1', flash: vi.fn(), close: vi.fn() }
    page = (await partOf(OrderQuantities as never, props as never)) as never
    return props
  }

  it('shows each step, and says why something is not known', async () => {
    await open()
    expect(cells().slice(1, 10)).toEqual(['100', '60', '90', '10', '20', '65', '5', '4', '110'])
    expect(cells()).toContain('—')
    expect(page.text()).toContain('cannot be told apart')
    expect(page.text()).toContain('Withdrawn')
    expect(whyUnknown({ shared: false, unit_unknown: true })).toContain('unit of this order')
    expect(whyUnknown(L)).toBe('')
  })
  it('writes down a confirmation, and withdraws one with a reason', async () => {
    const { flash } = await open()
    await page.press('CONFIRM')
    expect(page.box('QUANTITY').value).toBe('40')
    await page.fill('DAY OF DELIVERY', '2027-02-01')
    await page.fill('NUMBER OF THE PAPER', 'OC-3')
    await page.press('SAVE')
    expect(sent('fn_order_confirm').p).toMatchObject({ line_id: 'l1', qty: '40', reference: 'OC-3' })
    expect(sent('fn_order_confirm').p).not.toHaveProperty('name')
    expect(flash).toHaveBeenLastCalledWith('Saved', true)
    await page.press('WITHDRAW')
    await page.type('Wrong day', '[aria-label="Reason"]')
    await page.press('WITHDRAW')
    expect(sent('fn_order_confirm').p).toEqual({ withdraw: 'c1', note: 'Wrong day' })
  })
  it('puts goods on a shipment once it is chosen, and keeps the window when it is refused', async () => {
    const { flash } = await open({ 'rpc.fn_order_ship': NO })
    await page.press('SHIPMENT')
    await page.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Choose a shipment and enter a quantity', false)
    await page.fill('SHIPMENT', 's1')
    await page.press('SAVE')
    expect(sent('fn_order_ship')).toEqual({ p_line: 'l1', p_shipment: 's1', p_qty: 10 })
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(page.text()).toContain('GOODS ON A SHIPMENT')
  })
  it('splits a line between sales orders and stock', async () => {
    const { flash } = await open()
    expect(page.text()).toMatch(/Made to order.*SO-1 \/ 1 · SHIRT · 70.*Used in exports.*20.*Made to stock.*30/)
    await page.press('MADE FOR')
    // the order of the first row was cancelled since: it stays in the list with its name
    expect(page.text()).toContain('SO-1 / 1 · SHIRT')
    await page.press('+ SALES ORDER LINE')
    await page.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Choose a sales order line and enter a quantity', false)
    const second = page.at.querySelectorAll('select')[1].getAttribute('aria-labelledby')
    await page.type('x2', `[aria-labelledby="${second}"]`)
    await page.press('SAVE')
    expect(sent('fn_order_made_for').p).toEqual({
      line_id: 'l1',
      rows: [
        { so_line_id: 'x1', qty: '70' },
        { so_line_id: 'x2', qty: '30' },
      ],
    })
    await page.press('MADE FOR')
    await page.press('REMOVE')
    await page.press('SAVE')
    expect(sent('fn_order_made_for').p).toEqual({ line_id: 'l1', rows: [] })
    expect(inStock(100, [{ qty: '70.5' }, { qty: 40 }])).toBe(-10.5)
  })
  it('changes nothing on a cancelled order, and says why nothing could be read', async () => {
    await open({ 'rpc.fn_order_progress': { ...P, open: false } })
    expect(page.button('CONFIRM')?.disabled).toBe(true)
    await page.leave()
    await open({ 'rpc.fn_order_progress': NO })
    expect(page.text()).toContain('Not allowed')
  })
})

describe('bills beside the contract', () => {
  const B: Bill = {
    ...{ id: 'b1', bill_no: 'B-1', billed_on: '2026-12-20', consignment: 'W-1', contract: 'Line C-1', amount: 380 },
    ...{ charge_code: 'FREIGHT', currency: 'EGP', expected: 300, agreed: null, status: 'DISPUTED', reason: 'Too much' },
    ...{ reference: null, mine: false, tax: null, tax_expected: null },
    events: [{ id: 1, action: 'ENTERED', amount: 380, reference: null, note: null, day: '2026-12-20', by: 'Mona' }],
  }
  const PRICE = {
    ...{ id: 'p1', contract_id: 'k1', contract: 'Line C-1', charge_code: 'FREIGHT', basis: 'TEU', price: 100 },
    ...{ minimum: null, port_code: null, port_role: 'POD', feet: null, free_days: null, currency: 'EGP' },
    ...{ valid_from: null, valid_to: '2027-06-30', used: '2026-12-10' },
  }
  const HOME = {
    ...{ on: true, currency: 'EGP', categories: [], services: [], shipments: [], prices: [PRICE] },
    types: [{ charge_code: 'FREIGHT', name: 'Freight', basis: 'VALUE', treatment: 'STOCK', used: true }],
    consignments: [
      {
        consignment: 'W-1',
        received_on: '2026-12-10',
        lots: 1,
        goods: 1,
        no_value: false,
        charges: 0,
        categories: [],
        ports: [],
      },
    ],
    contracts: [{ id: 'k1', name: 'Line C-1', currency: 'EGP', valid_to: null }],
    sizes: [],
  }
  const open = async (bills: unknown, more: object = {}) => {
    serve({ 'rpc.fn_lcm_home': HOME, 'rpc.fn_bills': bills, ...more })
    page = (await partOf(LandedClient as never, {} as never)) as never
  }
  it('shows how far a bill is from the contract, and takes an agreement with its paper', async () => {
    await open([B, { ...B, id: 'b2', expected: null, status: 'SETTLED', agreed: 50 }])
    await page.press('BILLS')
    expect(cells()).toContain('80.00')
    expect(page.text()).toContain('In dispute')
    await page.press('ENTER AGREEMENT')
    await page.fill('AGREED AMOUNT', '320')
    await page.fill('NUMBER OF THE PAPER', 'CN-1')
    await page.fill('REASON', 'Agreed by mail')
    await page.press('SAVE')
    expect(sent('fn_bill_step')).toEqual({
      ...{ p_id: 'b1', p_action: 'SETTLE' },
      p: { note: 'Agreed by mail', reference: 'CN-1', agreed: '320' },
    })
  })
  it('says that there are none, or why they cannot be read', async () => {
    await open([])
    await page.press('BILLS')
    expect(page.text()).toContain('No bills yet.')
    await page.leave()
    await open(NO)
    await page.press('BILLS')
    expect(page.text()).toContain('Not allowed')
  })
  it('knows the steps of each state', () => {
    expect(billSteps({ status: 'DIFFERS' })).toEqual(['ACCEPT', 'DISPUTE', 'WITHDRAW'])
    expect(billSteps({ status: 'WITHDRAWN' })).toEqual([])
    expect(billGap({ amount: 100.1, expected: 100 })).toBe(0.1)
    expect(billGap({ amount: 1, expected: null })).toBeNull()
  })
  it('keeps a price that costs stand on, and sends the first day of the next one', async () => {
    await open([])
    await page.press('PRICES OF CONTRACTS')
    expect(cells()).toContain('… – 2027-06-30')
    expect(page.button('DELETE')?.disabled).toBe(true)
    await page.press('EDIT')
    expect(page.text()).toContain('it is added as a new price')
    await page.fill('FIRST DAY', '2027-01-01')
    await page.press('SAVE')
    expect(sent('fn_lcm_price_save').p).toMatchObject({ id: 'p1', valid_from: '2027-01-01', valid_to: '2027-06-30' })
    expect(sent('fn_lcm_price_save').p).not.toHaveProperty('used')
  })
  it('enters a bill beside the price of a consignment', async () => {
    const offer = {
      ...{ price_id: 'p1', charge_code: 'FREIGHT', contract: 'Line C-1', basis: 'TEU', price: 100, units: 3 },
      ...{ amount: 300, currency: 'EGP', running: false, booked: null, booked_stage: null },
    }
    const file = { consignment: 'W-1', currency: 'EGP', lots: [], charges: [], recalculate: false, shipments: [] }
    await open([], { 'rpc.fn_lcm_file': { ...file, offers: [offer] } })
    await page.press(page.button('OPEN') ? 'OPEN' : 'W-1')
    await page.press('ENTER BILL')
    await page.fill('BILL NUMBER', 'B-9')
    await page.fill('AMOUNT', '300')
    await page.press('SAVE')
    expect(sent('fn_bill_save').p).toMatchObject({ price_id: 'p1', consignment: 'W-1', bill_no: 'B-9', amount: '300' })
  })
})

describe('a tariff in use', () => {
  it('asks from which day changed prices count, and names the prices before', async () => {
    const c = {
      ...{ id: 'k1', tenant_id: 't1', party_kind: 'VOCC', party_name: 'Test Line', contract_no: null, currency: 'USD' },
      ...{ valid_from: '2026-01-01', valid_to: null, doc_path: null, doc_name: null, note: null, may_change: true },
      ...{ used: true, versions: [{ from: null, until: '2026-11-30', lines: 1 }], lines: [] },
    }
    serve({ 'rpc.fn_contracts': [c] })
    page = (await partOf(ContractsClient as never, { tenantId: 't1', isAdmin: false } as never)) as never
    expect(page.text()).toContain('2026-01-01 – 2026-11-30')
    await page.press('EDIT')
    await page.fill('CHANGED PRICES COUNT FROM', '2027-01-01')
    await page.press('SAVE')
    expect(sent('fn_contract_save').p_data).toMatchObject({ change_from: '2027-01-01' })
  })
})

describe('the file of a shipment', () => {
  const F: ShipmentFile = { closed: false, open: [{ code: 'BILLS', n: 1, what: 'B-2' }], events: [] }
  const open = async (file: ShipmentFile | null, mayClose = true) => {
    page = (await partOf(FileCard as never, { shipmentId: 's1', file, mayClose } as never)) as never
    await page.unfold()
  }
  it('names what is open and cannot be closed over it', async () => {
    serve({})
    await open(F)
    expect(page.text()).toContain('Bills that differ from their contract (1): B-2')
    expect(page.button('CLOSE THE FILE')?.disabled).toBe(true)
    await page.leave()
    await open(null)
    expect(page.text()).toBe('')
    await page.leave()
    await open({ ...F, open: [] }, false)
    expect(page.text()).toContain('Nothing is open')
    expect(page.button('CLOSE THE FILE')).toBeUndefined()
  })
  it('is closed, and opened again only with a reason', async () => {
    serve({})
    await open({ ...F, open: [] })
    await page.press('CLOSE THE FILE')
    expect(sent('fn_shipment_file_close')).toEqual({ p_shipment: 's1', p_close: true, p_note: '' })
    expect(refresh).toHaveBeenCalled()
    await page.leave()
    serve({ 'rpc.fn_shipment_file_close': NO })
    const events: ShipmentFile['events'] = [{ id: 1, action: 'CLOSED', note: null, day: '2026-12-25', by: 'Mona' }]
    await open({ closed: true, open: [], events })
    expect(page.button('OPEN AGAIN')?.disabled).toBe(true)
    await page.type('One more bill', '[aria-label="Reason"]')
    await page.press('OPEN AGAIN')
    expect(sent('fn_shipment_file_close')).toMatchObject({ p_close: false, p_note: 'One more bill' })
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).toContain('2026-12-25 · Closed Mona')
  })
})
