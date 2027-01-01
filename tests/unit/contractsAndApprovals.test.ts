// @vitest-environment jsdom
// Release 33 as a person uses it: approvals, prices in steps, taxes and service levels of a contract.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { chooseVehicle, VEHICLES } from './support/vehicles'

const { client, refresh } = vi.hoisted(() => ({ client: { db: {} as object }, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/x' }))
import { ApprovalsClient } from '@/features/approvals'
import { handoverForm, lateness, type Home as Approvals, type Waiting } from '@/features/approvals/lib/approvals'
import { ContractsClient } from '@/features/contracts'
import { freeMeasures, newContract, newLine as contractLine, toSave } from '@/features/contracts/lib/contract'
import { LandedClient } from '@/features/landed'
import { taxGap } from '@/features/landed/lib/bills'
import { priceForm, sentPrice, sizesFor } from '@/features/landed/lib/landed'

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

describe('approvals', () => {
  const W: Waiting = {
    ...{ kind: 'BILL', item: 'r1', label: 'Nile Line · B-7', amount: 200, currency: 'USD', since: '2026-12-20' },
    ...{ days: 4, page: '/customs/landed-cost', can_refuse: true, why: null, by: 'Mona' },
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
    expect(page.at.querySelector('td a')?.getAttribute('href')).toBe('/customs/landed-cost')
  })
  it('refuses with a reason, without the words of the screen', async () => {
    await show()
    await page.press('REFUSE')
    await page.fill('REASON', 'Too much')
    await page.press('SAVE')
    expect(sent('fn_approval_decide')).toEqual({
      p: { kind: 'BILL', item: 'r1', approve: false, note: 'Too much' },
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
      ...{ mot_codes: ['OFCL'], freight_code: null, country_code: null, product_code: null },
      steps: [{ from: 10, price: 90 }],
    }
    await open(LandedClient, {
      'rpc.fn_lcm_home': {
        ...{ on: true, currency: 'EGP', services: [], shipments: [], prices: [PRICE], consignments: [] },
        types: [{ charge_code: 'FREIGHT', name: 'Freight', basis: 'VALUE', treatment: 'STOCK', used: true }],
        contracts: [{ id: 'k1', name: 'Line C-1', currency: 'EGP', valid_to: null }],
        sizes: [
          { mot: 'OFCL', code: 'CNDYGP-40HC', basis: 'CONTAINER' },
          { mot: 'FEXP', code: '<10KGM', basis: 'KG' },
        ],
      },
      'rpc.fn_vehicles': VEHICLES,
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
    await page.press('EDIT')
    await page.fill('PRICE FOR', 'TRUCK')
    await chooseVehicle(page, 'PUEGTM')
    await page.fill('COUNTRY THE GOODS COME FROM', 'tr')
    await page.fill('PRODUCT', 'FAB-1')
    await page.press('SAVE')
    expect(sent('fn_lcm_price_save').p).toMatchObject({
      ...{
        basis: 'TRUCK',
        freight_code: 'PUEGTM-SC42',
        country_code: 'TR',
        product_code: 'FAB-1',
        mot_codes: ['OFCL'],
      },
    })
  })
  it('offers the steps of weight of the modes that are chosen', () => {
    const sizes = [
      { mot: 'FEXP', code: '<10KGM', basis: 'KG' },
      { mot: 'DEXP', code: '<10KGM', basis: 'KG' },
      { mot: 'APAX', code: '<45KGM', basis: 'KG' },
    ]
    const of = (basis: string, ...mot_codes: string[]) => sizesFor(sizes, { basis, mot_codes }).map(s => s.value)
    expect(of('KG')).toEqual(['<10KGM', '<45KGM'])
    expect(of('KG', 'APAX')).toEqual(['<45KGM'])
  })
  it('shows the prices of a tariff under their service', async () => {
    const price = {
      ...{ charge: 'DO', name: 'Delivery order', service: 'Delivery Order Fees', names: null, basis: 'CONSIGNMENT' },
      ...{ price: 80, minimum: null, free: null, feet: null, mots: ['OFCL'], code: null, country: null },
      ...{ product: null, port: null },
    }
    const c = {
      ...{ id: 'k1', tenant_id: 't1', party_kind: 'AUTHORITY', party_name: 'Line', contract_no: null, currency: 'USD' },
      ...{ valid_from: '2026-01-01', valid_to: null, doc_path: null, doc_name: null, note: null, may_change: true },
      ...{ is_tariff: true, lines: [], prices: [price, { ...price, price: 50, mots: ['OLCL'] }] },
    }
    await open(ContractsClient, { 'rpc.fn_contracts': [c] }, { tenantId: 't1', isAdmin: false, tariffs: true })
    expect(page.text()).toContain('Authority (port, road, customs)')
    expect(page.text().match(/Delivery Order Fees/g)).toHaveLength(1)
    expect(page.text()).toContain('80 USD Consignment OFCL')
    expect(page.text()).toContain('50 USD Consignment OLCL')
  })
  it('shows whether a service level was kept, and saves another one after the contract', async () => {
    const level = { measure: 'PORT_DAYS', days: 5, share: 90, n: 4, kept: 3, average: 5.5, met: false }
    const later = { ...level, measure: 'CLEARING_DAYS', n: 0, kept: 0, average: null, met: null }
    const c = {
      ...{ id: 'k1', tenant_id: 't1', party_kind: 'BRKR', party_name: 'Delta', contract_no: null, currency: 'USD' },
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
