// @vitest-environment jsdom
// Release 33 as a person uses it: purchase requests, approvals, prices in steps, taxes and service levels of a contract.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, refresh } = vi.hoisted(() => ({ client: { db: {} as object }, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/x' }))
import { ApprovalsClient } from '@/features/approvals'
import { handoverForm, lateness, type Home as Approvals, type Waiting } from '@/features/approvals/lib/approvals'
import { ContractsClient } from '@/features/contracts'
import { freeMeasures, newContract, newLine as contractLine, toSave } from '@/features/contracts/lib/contract'
import { LandedClient } from '@/features/landed'
import { taxGap } from '@/features/landed/lib/bills'
import { priceForm, sentPrice } from '@/features/landed/lib/landed'
import { RequestsClient } from '@/features/requests'
import {
  guessOf,
  orderForm,
  requestForm,
  sentOrder,
  sentRequest,
  stepsOf,
  type Home,
  type Request,
} from '@/features/requests/lib/requests'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<never>>>
afterEach(() => page?.leave())
const NO = { error: { message: 'Not allowed' } }
const open = async (screen: unknown, answers: Record<string, unknown>, props: object = {}) => {
  server = fakeDb(answers)
  client.db = server.db
  page = (await partOf(screen as never, props as never)) as never
}
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown>

const YARN = { id: 'l1', line_no: 1, item_code: 'YARN', description: 'Cotton yarn', uom: 'KG', qty: 100 }
const R: Request = {
  ...{ id: 'r1', request_no: 'PR-2026-0001', needed_on: '2027-01-10', purpose: 'Winter order', currency: 'USD' },
  ...{ status: 'APPROVED', reason: null, created_at: '2026-12-20T08:00:00Z', mine: false, by: 'Mona', decided: 'Ali' },
  lines: [
    { ...YARN, price_guess: 2, ordered: 40 },
    { ...YARN, id: 'l2', line_no: 2, item_code: 'DYE', description: null, price_guess: null, ordered: 100 },
  ],
  orders: [
    { id: 'o1', order_no: 'PO-7', status: 'open' },
    { id: 'o2', order_no: 'PO-8', status: 'cancelled' },
  ],
}
const HOME: Home = { organization: 'k1', manager: false, purchasing: true, by_hand: true, requests: [R] }

describe('purchase requests', () => {
  const PARTY = { key: 'V-1', stakeholder_id: 'p1', name: 'Nile Mills', active: true, approval: 'approved' }
  const show = (home: object = HOME, more: object = {}) =>
    open(RequestsClient, {
      ...{ 'rpc.fn_purchase_requests': home, 'rpc.fn_partner_list_v2': [PARTY] },
      ...{ 'rpc.fn_master_uoms': [{ code: 'KG', name: 'Kilogram', use: 'weight' }], ...more },
    })

  it('offers each person only the steps that person has', () => {
    const steps = (part: Partial<Request>, home: Partial<Home> = {}) => stepsOf({ ...R, ...part }, { ...HOME, ...home })
    expect(steps({ status: 'DRAFT', mine: true })).toEqual(['SUBMIT', 'EDIT', 'WITHDRAW'])
    expect(steps({ status: 'DRAFT' })).toEqual([])
    expect(steps({ status: 'SUBMITTED' }, { manager: true })).toEqual(['APPROVE', 'REFUSE'])
    expect(steps({ status: 'SUBMITTED', mine: true }, { manager: true })).toEqual(['BACK', 'WITHDRAW'])
    expect(steps({ status: 'SUBMITTED' })).toEqual([])
    expect(steps({})).toEqual(['ORDER', 'CLOSE'])
    expect(steps({}, { by_hand: false })).toEqual(['CLOSE'])
    expect(steps({}, { purchasing: false, manager: true })).toEqual(['CLOSE'])
    expect(steps({}, { purchasing: false })).toEqual([])
    expect(steps({ lines: [R.lines[1]] })).toEqual(['CLOSE'])
    expect(steps({ status: 'CLOSED' })).toEqual([])
  })
  it('counts the cost only where somebody named a price', () => {
    expect(guessOf(R)).toBe(200)
    expect(guessOf({ lines: [R.lines[1]] })).toBeNull()
  })
  it('sends an order for what is left, without lines that come later', () => {
    const f = orderForm(R, '2026-12-25')
    expect(f.lines).toEqual([{ line_id: 'l1', label: 'YARN · Cotton yarn', left: '60 KG', qty: '60', unit_price: '2' }])
    expect(sentOrder({ ...f, lines: [...f.lines, { ...f.lines[0], line_id: 'l9', qty: '' }] }).lines).toEqual([
      { line_id: 'l1', qty: '60', unit_price: '2' },
    ])
    expect(sentRequest(requestForm()).lines).toEqual([])
    expect(requestForm(R).lines[1]).toMatchObject({ description: '', price_guess: '' })
  })
  it('shows what was asked and ordered, and makes the order', async () => {
    await show()
    expect(page.text()).toContain('YARN: 40 / 100 KG')
    expect(page.text()).toContain('Cancelled')
    await page.press('MAKE ORDER')
    await page.fill('ORDER NUMBER', 'PO-9')
    const party = page.at.querySelector('#request-parties option')?.getAttribute('value') ?? ''
    expect(party).toContain('Nile Mills')
    await page.type(party, '[aria-label="External organization"]')
    await page.fill('QUANTITY', '50')
    await page.fill('UNIT PRICE', '2.5')
    await page.press('SAVE')
    expect(sent('fn_purchase_request_order').p).toMatchObject({
      ...{ request_id: 'r1', order_no: 'PO-9', stakeholder_id: 'p1', partner_key: 'V-1', currency: 'USD' },
      lines: [{ line_id: 'l1', qty: '50', unit_price: '2.5' }],
    })
    expect(page.text()).toContain('Purchase order saved')
  })
  it('makes no order when the external organizations cannot be read', async () => {
    await show(HOME, { 'rpc.fn_partner_list_v2': NO })
    await page.press('MAKE ORDER')
    expect(page.text()).toContain('Not allowed')
    expect(page.button('SAVE')).toBeUndefined()
  })
  it('asks for goods, adds and takes out a line, and keeps the window when it is refused', async () => {
    await show({ ...HOME, requests: [] }, { 'rpc.fn_purchase_request_save': NO })
    expect(page.text()).toContain('No purchase requests yet.')
    await page.press('+ NEW REQUEST')
    await page.fill('WHAT IT IS FOR', 'Spare parts')
    await page.fill('NEEDED ON', '2027-02-01')
    await page.fill('DESCRIPTION', 'Needles')
    await page.fill('QUANTITY', '5')
    await page.type('KG', 'select[aria-label="UOM"]')
    await page.fill('EXPECTED PRICE FOR ONE', '3')
    await page.press('+ ADD GOODS/SERVICE')
    await page.press('REMOVE LINE')
    await page.press('+ ADD GOODS/SERVICE')
    const answer = sent('fn_purchase_request_save')
    expect(answer).toBeUndefined()
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    expect(page.button('SAVE')).toBeDefined()
  })
  it('changes a draft and sends it on', async () => {
    const draft = { ...R, status: 'DRAFT', mine: true, orders: [], lines: [{ ...R.lines[0], ordered: 0 }] }
    await show({ ...HOME, requests: [draft] })
    await page.press('EDIT')
    await page.fill('QUANTITY', '120')
    await page.press('SAVE')
    expect(sent('fn_purchase_request_save').p).toMatchObject({ id: 'r1', lines: [{ item_code: 'YARN', qty: '120' }] })
    await page.press('SEND FOR APPROVAL')
    expect(sent('fn_purchase_request_step')).toMatchObject({ p_id: 'r1', p_action: 'SUBMIT' })
  })
  it('refuses with a reason, and says that orders come from a source', async () => {
    await show({ ...HOME, manager: true, by_hand: false, requests: [{ ...R, status: 'SUBMITTED' }] })
    expect(page.text()).toContain('reads purchase orders from a source only')
    await page.press('REFUSE')
    await page.type('Too dear', '[aria-label="Reason"]')
    await page.press('REFUSE')
    expect(sent('fn_purchase_request_step')).toEqual({ p_id: 'r1', p_action: 'REFUSE', p_note: 'Too dear' })
    await page.press('APPROVE')
    expect(sent('fn_purchase_request_step')).toMatchObject({ p_action: 'APPROVE' })
  })
  it('takes a sent request back', async () => {
    await show({ ...HOME, requests: [{ ...R, status: 'SUBMITTED', mine: true }] })
    await page.press('TAKE BACK')
    expect(sent('fn_purchase_request_step')).toMatchObject({ p_action: 'BACK' })
  })
  it('says why the requests cannot be read', async () => {
    await show(NO)
    expect(page.text()).toContain('Not allowed')
  })
})

describe('approvals', () => {
  const W: Waiting = {
    ...{ kind: 'PURCHASE', item: 'r1', label: 'PR-2026-0001', amount: 200, currency: 'USD', since: '2026-12-20' },
    ...{ days: 4, page: '/purchase-requests', can_refuse: true, why: null, by: 'Mona' },
  }
  const H = { from: 'Ali', to: 'Sara', first_day: '2026-12-24', last_day: '2026-12-31', note: null }
  const A: Approvals = {
    ...{ manager: true, me: 'u1', stands_in: [], setting: { remind: 3, late: 7 } },
    waiting: [
      W,
      { ...W, kind: 'YEAR', item: 'y1', label: '2026', amount: null, days: 9, can_refuse: false },
      { ...W, kind: 'BILL', item: 'b1', label: 'B-1', days: 0, why: 'OWN', by: null },
    ],
    people: [
      { id: 'u1', name: 'Ali', manager: true },
      { id: 'u2', name: 'Sara', manager: false },
    ],
    handovers: [
      { id: 'h1', ...H, state: 'NOW' },
      { id: 'h2', ...H, state: 'ENDED' },
    ],
    decisions: [
      {
        ...{ id: 1, kind: 'COST', label: 'LC-1', decision: 'APPROVED', note: null, day: '2026-12-21', by: 'Sara' },
        for: 'Ali',
      },
      {
        id: 2,
        kind: 'CLAIM',
        label: 'CL-1',
        decision: 'REFUSED',
        note: 'Late',
        day: '2026-12-22',
        by: null,
        for: null,
      },
    ],
  }
  const show = (home: unknown = A, more: object = {}) => open(ApprovalsClient, { 'rpc.fn_approvals': home, ...more })

  it('knows what waits too long, and who can hand over', () => {
    expect([0, 3, 7].map(days => lateness({ days }, A.setting))).toEqual(['new', 'remind', 'late'])
    expect(handoverForm(A, '2026-12-25')).toMatchObject({ from_user: 'u1', first_day: '2026-12-25' })
    expect(handoverForm({ ...A, me: 'u2' }, '2026-12-25').from_user).toBe('')
  })
  it('lists what waits, and says why somebody cannot approve', async () => {
    await show()
    expect(page.text()).toContain('200.00 USD')
    expect(page.text()).toContain('You prepared this: another person has to approve it')
    expect([...page.at.querySelectorAll('button')].filter(b => b.textContent === 'APPROVE')).toHaveLength(2)
    expect([...page.at.querySelectorAll('button')].filter(b => b.textContent === 'REFUSE')).toHaveLength(1)
    expect(page.at.querySelector('td a')?.getAttribute('href')).toBe('/purchase-requests')
  })
  it('refuses with a reason, without the words of the screen', async () => {
    await show()
    await page.press('REFUSE')
    await page.fill('REASON', 'No budget')
    await page.press('SAVE')
    expect(sent('fn_approval_decide')).toEqual({
      p: { kind: 'PURCHASE', item: 'r1', approve: false, note: 'No budget' },
    })
  })
  it('keeps the window when the approval is refused by the database', async () => {
    await show(A, { 'rpc.fn_approval_decide': NO })
    await page.press('APPROVE')
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    expect(page.button('SAVE')).toBeDefined()
  })
  it('hands over for some days, ends it, and sets the days of the reminders', async () => {
    await show()
    await page.press('DURING AN ABSENCE')
    await page.press('END NOW')
    expect(sent('fn_approval_handover_save')).toEqual({ p: { end: 'h1' } })
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.fill('REMIND THE MANAGERS AFTER DAYS', '2')
    await page.fill('TELL THE LOGISTICS DIRECTOR AFTER DAYS', '5')
    await page.press('SAVE')
    expect(Object.values(sent('fn_approval_setting_save'))).toEqual([2, 5])
    await page.press('+ HAND OVER')
    await page.fill('WHO APPROVES', 'u2')
    await page.fill('LAST DAY', '2027-01-05')
    await page.fill('NOTE', 'Holiday')
    const saves = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'SAVE')
    expect(saves.length).toBeGreaterThan(1)
  })
  it('shows what was decided here, and for whom', async () => {
    await show()
    await page.press('DECIDED HERE')
    expect(page.text()).toContain('Landed cost adjustment')
    expect(page.text()).toContain('Refused')
  })
  it('gives a person without the right an empty list that explains itself', async () => {
    const none = { ...A, manager: false, waiting: [], handovers: [], decisions: [] }
    await show(none)
    expect(page.text()).toContain('You see approvals here when a manager lets you approve')
    await page.press('DURING AN ABSENCE')
    expect(page.text()).toContain('Nothing was handed over yet.')
    expect(page.button('+ HAND OVER')).toBeUndefined()
    await page.press('DECIDED HERE')
    expect(page.text()).toContain('Nothing was decided here yet.')
    await page.leave()
    await show({ ...none, stands_in: [{ name: 'Ali', last_day: '2026-12-31' }], waiting: [W] })
    expect(page.text()).toContain('Ali → 2026-12-31')
    expect(page.at.querySelector('td a')).toBeNull()
    await page.leave()
    await show(NO)
    expect(page.text()).toContain('Not allowed')
  })
})

describe('contracts: prices in steps, taxes and service levels', () => {
  it('leaves out steps with nothing in them, and all steps of a price for the whole consignment', () => {
    const f = priceForm({ basis: 'TEU', price: 100, steps: [{ from: 10, price: 90 }], step_way: 'ALL', tax_pct: 14 })
    expect(f).toMatchObject({ step_way: 'ALL', tax_pct: '14', steps: [{ from: '10', price: '90' }] })
    expect(sentPrice({ ...f, steps: [...f.steps, { from: '', price: '' }] }).steps).toHaveLength(1)
    expect(sentPrice({ ...f, basis: 'CONSIGNMENT' }).steps).toEqual([])
    expect(taxGap({ tax: 15, tax_expected: 14 })).toBe(1)
    expect(taxGap({ tax: null, tax_expected: null })).toBeNull()
  })
  it('names each service level once, and saves a contract that has no days prices', () => {
    const level = { measure: 'PORT_DAYS' as const, days: '5', share: '90' }
    expect(freeMeasures({ levels: [level] }).map(m => m.value)).toEqual(['CLEARING_DAYS', 'ARRIVAL_DELAY'])
    expect(toSave({ ...newContract(), lines: [contractLine()], levels: [level] }).data).toMatchObject({
      lines: [],
      levels: [level],
    })
    expect(
      toSave({ ...newContract(), lines: [{ ...contractLine(), steps: [{ from: '8', price: '' }] }] }).problem,
    ).toBe('Enter both the day and the price, or leave both empty')
  })
  it('enters a price with steps', async () => {
    const PRICE = {
      ...{ id: 'p1', contract_id: 'k1', contract: 'Line C-1', charge_code: 'FREIGHT', basis: 'TEU', price: 100 },
      ...{ minimum: null, port_code: null, port_role: 'POD', feet: null, free_days: null, currency: 'EGP' },
      ...{ valid_from: null, valid_to: null, used: null, step_way: 'EACH', tax_pct: 14 },
      steps: [{ from: 10, price: 90 }],
    }
    await open(LandedClient, {
      'rpc.fn_lcm_home': {
        ...{ on: true, currency: 'EGP', services: [], shipments: [], prices: [PRICE], consignments: [] },
        types: [{ charge_code: 'FREIGHT', name: 'Freight', basis: 'VALUE', treatment: 'STOCK', used: true }],
        contracts: [{ id: 'k1', name: 'Line C-1', currency: 'EGP', valid_to: null }],
      },
    })
    await page.press('PRICES OF CONTRACTS')
    expect(page.text()).toContain('14 %')
    await page.press('EDIT')
    await page.fill('HOW THE STEPS COUNT', 'ALL')
    await page.fill('TAX ON TOP (%)', '5')
    await page.press('SAVE')
    expect(sent('fn_lcm_price_save').p).toMatchObject({
      ...{ step_way: 'ALL', tax_pct: '5' },
      steps: [{ from: '10', price: '90' }],
    })
  })
  it('shows whether a service level was kept, and saves another one after the contract', async () => {
    const level = { measure: 'PORT_DAYS', days: 5, share: 90, n: 4, kept: 3, average: 5.5, met: false }
    const later = { ...level, measure: 'CLEARING_DAYS', n: 0, kept: 0, average: null, met: null }
    const c = {
      ...{ id: 'k1', tenant_id: 't1', party_kind: 'BROKER', party_name: 'Delta', contract_no: null, currency: 'USD' },
      ...{ valid_from: '2026-01-01', valid_to: null, doc_path: null, doc_name: null, note: null, may_change: true },
      ...{ used: false, versions: [], lines: [], levels: [level, later] },
    }
    const answers = { 'rpc.fn_contracts': [c], 'rpc.fn_contract_save': 'k1' }
    await open(ContractsClient, answers, { tenantId: 't1', isAdmin: false })
    expect(page.text()).toContain('Not kept')
    expect(page.text()).toContain('3/4 · Ø 5.5')
    expect(page.text()).toContain('Nothing to compare yet')
    await page.press('EDIT')
    await page.fill('AT MOST DAYS', '6')
    await page.press('+ ADD SERVICE LEVEL')
    expect(page.button('+ ADD SERVICE LEVEL')).toBeUndefined()
    await page.press('SAVE')
    const saved = sent('fn_contract_levels_save')
    expect(saved.p_contract).toBe('k1')
    expect(saved.p_levels).toHaveLength(3)
    expect(saved.p_levels).toMatchObject([{ measure: 'PORT_DAYS', days: '6', share: '90' }, {}, {}])
  })
})
