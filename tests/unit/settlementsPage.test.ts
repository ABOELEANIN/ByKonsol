// @vitest-environment jsdom
// CUSTOMS SETTLEMENTS as a person uses it: the amounts of each stage, every step, payments, what a report found, rules.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { SettlementsClient } from '@/features/settlements'
import type { Answer, Found, Home, Rule, Settlement } from '@/features/settlements/lib/settlements'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => page.leave())
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => (server.last(`rpc.fn_stl_${fn}`, 'call') as { p: Record<string, unknown> }).p
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

// 100,000 of duty over three months at 1.5 %, of which 40,000 was paid after one month
const S: Settlement = {
  ...{ id: 's1', settlement_no: 'ST-1', line_id: 'l1', year_id: 'y1', year: '2026', report_id: null, product: 'SHIRT' },
  ...{ qty: 120, uom: 'KG', cause: 'Too much yarn used', principal: 100000, vat_on_duty: 0, other_duty: 0 },
  ...{ currency: 'EGP', counts_from: '2026-01-10', counts_until: null, found_on: '2026-12-31' },
  ...{ required_on: '2026-12-31', due_on: '2027-01-31', internal: 'DRAFT', customs: 'NOT_SENT', paid: 'NOT_PAID' },
  ...{ submitted_on: null, assessed_on: null, assessment_no: null, authorised_at: null, authoriser: null },
  ...{ finance_at: null, finance: null, mine: true, prepared: 'Mona', approver: null, declaration_no: 'ICD-1' },
  ...{ line_no: 1, registered_on: '2026-01-10', released_on: '2026-01-12', regime: 'TEMP_ADMISSION' },
  ...{ item_code: 'YARN', description: 'Cotton yarn', hs_code: '520512', origin: 'IN', imported: 1000 },
  ...{ import_uom: 'KG', customs_value: 50000, value_currency: 'USD', fx_rate: 50, duty_rate: 5, pof: 'Cairo' },
  ...{ pod: 'Alexandria', lots: 'L-1', exception: null },
  calc: {
    ...{ from: '2026-01-10', until: '2026-04-09', month_pct: 1.5, part_month: 'FULL', charge: 3300 },
    parts: [
      { amount: 40000, from: '2026-01-10', until: '2026-02-09', months: 1, charge: 600, paid: true },
      { amount: 60000, from: '2026-01-10', until: '2026-04-09', months: 3, charge: 2700, paid: false },
    ],
    ...{ vat_pct: 14, vat_from: 'RULE', vat: 462, additional: 3762, total: 103762 },
  },
  rule: {
    ...{ regime: 'ANY', valid_from: '2020-11-12', starts_at: 'REGISTERED', basis: 'Customs Law 207 of 2020' },
    ...{ own: false, confirmed: false },
  },
  sums: [
    { code: 'DUTY_PRINCIPAL_DUE', amount: 100000, paid: 40000, assessed: false },
    { code: 'ADDITIONAL_CUSTOMS_CHARGE', amount: 3300, paid: 0, assessed: false },
    { code: 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', amount: 462, paid: 0, assessed: false },
    { code: 'OTHER_DUTY_ADJUSTMENT', amount: 0, paid: 0, assessed: false },
    { code: 'OTHER_VAT_ADJUSTMENT', amount: 0, paid: 0, assessed: false },
  ],
  kept: [{ stage: 'CALCULATED', code: 'DUTY_PRINCIPAL_DUE', amount: 100000, as_of: '2026-04-09' }],
  payments: [
    {
      ...{ id: 7, paid_on: '2026-02-09', receipt: 'RC-1', duty: 40000, charge: 0, vat: 0, other_duty: 0 },
      ...{ other_vat: 0, undone_why: null, by: 'Omar' },
    },
    {
      ...{ id: 6, paid_on: '2026-02-08', receipt: 'RC-0', duty: 1, charge: 0, vat: 0, other_duty: 0 },
      ...{ other_vat: 0, undone_why: 'typed twice', by: null },
    },
  ],
  events: [{ id: 1, action: 'PREPARE', happened_on: '2026-12-31', reference: null, note: 'first', by: 'Mona' }],
  ...{ papers: [], from_report: false, differences: [] },
}
const RULE: Rule = {
  ...{ id: 1, regime: 'ANY', month_pct: 1.5, part_month: 'FULL', starts_at: 'REGISTERED', vat_pct: null },
  ...{ basis: 'Customs Law 207 of 2020', valid_from: '2020-11-12', own: false, confirmed: false, by: null },
  ...{ status: 'APPROVED', decided_why: null, mine: false, decider: null },
}
const FOUND: Found = {
  ...{ report_id: 'r1', year: '2026', line_id: 'l1', declaration_no: 'ICD-1', line_no: 1, regime: 'TEMP_ADMISSION' },
  ...{ registered_on: '2026-01-10', product: 'SHIRT', material: 'YARN', treatment: 'DUTY_DUE', uom: 'KG' },
  ...{ currency: 'EGP', qty: 120, duty: 12000, vat: 1680, id: 'x1', exposure_no: 'EX-1', kind: 'EXCESS' },
  ...{ year_open: true, site_code: 'F1', lot_no: 'L-1', state: 'OPEN', settlements: null },
  ...{ left_qty: 120, left_duty: 12000, left_vat: 1680 },
  orders: [
    {
      ...{ order_no: 'MO-1', finished_on: '2026-05-01', accepted: 1180, actual: 1300, excess: 120, favourable: 0 },
      figures: 'N-1 v1',
    },
  ],
  history: [
    { id: 1, what: 'FOUND', version: 1, qty_before: null, qty: 100, duty_before: null, duty: 10000, day: '2026-12-30' },
    {
      id: 2,
      what: 'CHANGED',
      version: 2,
      qty_before: 100,
      qty: 120,
      duty_before: 10000,
      duty: 12000,
      day: '2026-12-31',
    },
  ],
  answers: [],
}
const ANSWER: Answer = {
  ...{ id: 'a1', kind: 'WAIVED', qty: 20, duty: 2000, vat: 280, reference: 'LTR-1', reason: 'accepted by letter' },
  ...{ status: 'PROPOSED', decided_why: null, mine: false, day: '2026-12-31', decided_on: null, by: 'Mona' },
  ...{ decider: null, papers: [] },
}
const HOME: Home = {
  sources: [{ id: 9, name: 'Customs Authority, Law 1, 5' }],
  ...{ organization: 'o1', settlements: [S], found: [FOUND] },
  rules: [RULE, { ...RULE, id: 2, regime: 'TEMP_ADMISSION', vat_pct: 14, own: true, confirmed: true, by: 'Omar' }],
  lines: [
    {
      ...{ line_id: 'l1', declaration_no: 'ICD-1', line_no: 1, description: 'Cotton yarn', regime: 'TEMP_ADMISSION' },
      ...{ registered_on: '2026-01-10', currency: 'EGP', duty: 125000, vat: 14000 },
    },
  ],
}
const at = (s: Partial<Settlement>) => ({ ...HOME, settlements: [{ ...S, ...s }] })

async function open(tab?: string, home: object = HOME) {
  server = fakeDb({ 'rpc.fn_stl_home': home })
  client.db = server.db
  page = await partOf(SettlementsClient, {})
  if (tab) await page.press(tab)
}
/** Presses a button that asks for a reason first */
const because = async (label: string, reason: string) => {
  await page.press(label)
  await page.type(reason, '[aria-label="Reason"]')
  await page.press(label)
}

describe('customs settlements', () => {
  it('says why nothing can be shown, and what is still empty', async () => {
    await open(undefined, NO)
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_stl_home'] = { ...HOME, settlements: [], found: [], lines: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No settlements yet.')
    await page.press('FOUND BY THE YEARLY REPORT')
    expect(page.text()).toContain('Nothing waits here.')
  })

  it('keeps duty, charge, VAT and what is open apart, for each currency', async () => {
    await open(undefined, { ...HOME, settlements: [S, { ...S, id: 's2', settlement_no: 'ST-2', currency: 'USD' }] })
    expect(cells().slice(0, 7)).toEqual([
      ...['EGP', '100,000.00', '3,300.00', '462.00', '0.00', '103,762.00', '63,762.00'],
    ])
    expect(cells()).toContain('USD')
    await page.press('SHOW')
    expect(page.text()).toContain('Verify statutory applicability before final regulatory posting.')
    expect(page.text()).toContain('RC-0 · typed twice')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toMatch(/60,000\.00 × 1\.5 % × 3/)
    await page.press('CLOSE')
    expect(page.text()).not.toContain('RC-0')
  })

  it('never shows an unknown VAT as 0', async () => {
    const calc = { ...S.calc, vat_pct: null, vat: null, additional: null, total: null }
    const sums = S.sums.map(x => (x.code === 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' ? { ...x, amount: null } : x))
    await open(undefined, at({ calc, sums, customs_value: null, fx_rate: null, duty_rate: null, imported: null }))
    expect(cells().slice(3, 8)).toEqual(['—', '0.00', '—', '—', '1'])
    await page.press('SHOW')
    expect(page.text()).toContain('The VAT rate on the monthly charge is not known.')
  })

  it('writes a settlement for one line and changes a draft', async () => {
    await open()
    await page.press('+ NEW SETTLEMENT')
    await page.fill('NUMBER OF THIS SETTLEMENT', 'ST-9')
    await page.fill('LINE OF THE IMPORT DECLARATION', 'l1')
    expect(page.text()).toContain('The whole line bears 125,000.00 duty and 14,000.00 VAT in EGP.')
    await page.fill('WHY IT HAS TO BE SETTLED', 'found by customs')
    await page.fill('DUTY THAT IS DUE', '50')
    server.answers['rpc.fn_stl_save'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_stl_save'] = 's9'
    await page.press('SAVE')
    expect(sent('save')).toMatchObject({ settlement_no: 'ST-9', line_id: 'l1', principal: '50' })
    await page.press('SHOW')
    await page.press('CHANGE')
    expect(() => page.box('LINE OF THE IMPORT DECLARATION')).toThrow()
    await page.fill('WHY IT HAS TO BE SETTLED', 'checked again')
    await page.press('SAVE')
    expect(sent('save')).toMatchObject({ id: 's1', cause: 'checked again', principal: '100000' })
  })

  it('offers only the steps that fit: reviewed, approved, sent, assessed, accepted, paid, closed', async () => {
    await open()
    await page.press('SHOW')
    const next = async (label: string, s: Partial<Settlement>) => {
      server.answers['rpc.fn_stl_home'] = at(s)
      await page.press(label)
      return sent('step')
    }
    expect(page.button('APPROVE')).toBeUndefined()
    expect(await next('REVIEWED', { internal: 'REVIEWED' })).toEqual({ id: 's1', action: 'REVIEW', note: '' })
    expect(await next('APPROVE', { internal: 'APPROVED' })).toMatchObject({ action: 'APPROVE' })
    await page.press('SEND TO CUSTOMS')
    expect(page.text()).toContain('It can be sent only with an exception that another person approved')
    await page.fill('NUMBER OF THE PAPER', 'SUB-1')
    await page.fill('NOTE', 'our lawyer agrees')
    server.answers['rpc.fn_stl_home'] = at({ internal: 'APPROVED', customs: 'SUBMITTED' })
    await page.press('SAVE')
    expect(sent('step')).toMatchObject({ action: 'SUBMIT', reference: 'SUB-1', note: 'our lawyer agrees' })
    await page.press('ASSESSMENT OF CUSTOMS')
    await page.fill('NUMBER OF THE PAPER', 'AS-1')
    server.answers['rpc.fn_stl_home'] = at({ internal: 'APPROVED', customs: 'ASSESSED', assessment_no: 'AS-1' })
    await page.press('SAVE')
    expect(sent('step')).toMatchObject({ action: 'ASSESS', reference: 'AS-1' })
    server.answers['rpc.fn_stl_home'] = at({ internal: 'APPROVED', customs: 'DISPUTED' })
    await because('DISPUTE', 'the rate is wrong')
    expect(sent('step')).toEqual({ id: 's1', action: 'DISPUTE', note: 'the rate is wrong' })
    await next('ACCEPT THE ASSESSMENT', { internal: 'APPROVED', customs: 'ACCEPTED' })
    expect(page.button('WRITE A PAYMENT DOWN')).toBeUndefined()
    const allowed: Partial<Settlement> = { internal: 'APPROVED', customs: 'ACCEPTED', authorised_at: '2027-01-02' }
    expect(await next('ALLOW THE PAYMENT', allowed)).toMatchObject({ action: 'AUTHORISE' })
    await page.press('WRITE A PAYMENT DOWN')
    await page.fill('NUMBER OF THE RECEIPT', 'RC-2')
    server.answers['rpc.fn_stl_home'] = at({ ...allowed, paid: 'PAID' })
    await page.press('SAVE')
    expect(sent('pay')).toMatchObject({ id: 's1', receipt: 'RC-2' })
    expect(await next('CONFIRMED BY FINANCE', { ...allowed, paid: 'PAID', finance_at: '2027-01-03' })).toMatchObject({
      action: 'FINANCE',
    })
    expect(page.text()).toContain('Confirmed by Finance')
    await page.press('CLOSED BY CUSTOMS')
    await page.fill('NUMBER OF THE PAPER', 'CL-1')
    server.answers['rpc.fn_stl_home'] = at({ ...allowed, paid: 'PAID', customs: 'CLOSED' })
    await page.press('SAVE')
    expect(sent('step')).toMatchObject({ action: 'CLOSE', reference: 'CL-1' })
    expect(page.button('UNDO')).toBeUndefined()
  })

  it('takes a payment back with a reason, and withdraws a settlement', async () => {
    await open()
    await page.press('SHOW')
    await because('UNDO', 'wrong receipt')
    expect(server.last('rpc.fn_stl_pay_undo', 'call')).toEqual({ p_id: 7, p_note: 'wrong receipt' })
    server.answers['rpc.fn_stl_home'] = at({ internal: 'WITHDRAWN', payments: [] })
    await because('WITHDRAW', 'not needed')
    expect(sent('step')).toMatchObject({ action: 'WITHDRAW' })
    expect(page.button('CHANGE')).toBeUndefined()
    expect(page.text()).toContain('Nothing was paid yet.')
  })

  it('shows where a difference comes from and settles it without typing its amounts', async () => {
    await open('FOUND BY THE YEARLY REPORT')
    expect(page.text()).toContain('EX-1')
    await page.press('OPEN')
    expect(page.text()).toContain('MO-1')
    expect(page.text()).toContain('100 → 120')
    await page.press('PREPARE A SETTLEMENT')
    expect(() => page.box('DUTY THAT IS DUE')).toThrow()
    await page.fill('NUMBER OF THIS SETTLEMENT', 'ST-3')
    await page.press('SAVE')
    expect(sent('save')).toMatchObject({ report_id: 'r1', product: 'SHIRT', qty: '120' })
    for (const typed of ['principal', 'vat_on_duty', 'other_duty']) expect(sent('save')).not.toHaveProperty(typed)
  })

  it('answers a difference without a payment; approving, refusing and taking back are told', async () => {
    const found = (f: Partial<Found>) => ({ ...HOME, found: [{ ...FOUND, ...f }] })
    await open('FOUND BY THE YEARLY REPORT')
    await page.press('OPEN')
    await page.press('ANSWER WITHOUT A PAYMENT')
    await page.fill('QUANTITY', '20')
    await page.fill('NUMBER OF THE PAPER', 'LTR-1')
    await page.fill('REASON', 'accepted by letter')
    server.answers['rpc.fn_stl_home'] = found({ state: 'IN_WORK', answers: [ANSWER] })
    await page.press('SAVE')
    expect(server.last('rpc.fn_exp_answer_save', 'call')).toEqual({
      p: { exposure_id: 'x1', kind: 'WAIVED', qty: '20', reference: 'LTR-1', reason: 'accepted by letter' },
    })
    server.answers['rpc.fn_exp_answer_step'] = NO
    await page.press('APPROVE')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_exp_answer_step'] = null
    await because('REFUSE', 'no letter')
    expect(server.last('rpc.fn_exp_answer_step', 'call')).toEqual({
      p_id: 'a1',
      p_action: 'REFUSE',
      p_note: 'no letter',
    })
    server.answers['rpc.fn_stl_home'] = found({
      state: 'DONE',
      left_qty: 0,
      answers: [{ ...ANSWER, status: 'APPROVED' }],
    })
    await page.press('APPROVE')
    expect(server.last('rpc.fn_exp_answer_step', 'call')).toMatchObject({ p_action: 'APPROVE' })
    expect(page.button('PREPARE A SETTLEMENT')).toBeUndefined()
    await because('TAKE BACK', 'the letter was withdrawn')
    expect(server.last('rpc.fn_exp_answer_step', 'call')).toMatchObject({ p_action: 'TAKE_BACK' })
    await page.press('CLOSE')
    expect(page.text()).toContain('Nothing waits here.')
    await page.press('Show settled and answered ones too')
    expect(page.text()).toContain('Settled or answered')
  })

  it('a gap has no settlement, and a closed year takes no answer', async () => {
    const gap = { ...FOUND, kind: 'NOT_EXPLAINED', line_id: null, declaration_no: null, orders: [], history: null }
    await open('FOUND BY THE YEARLY REPORT', { ...HOME, found: [gap] })
    await page.press('OPEN')
    expect(page.button('PREPARE A SETTLEMENT')).toBeUndefined()
    expect(page.button('ANSWER WITHOUT A PAYMENT')).toBeDefined()
    expect(page.text()).toContain('No orders are kept for this report.')
    await page.leave()
    await open('FOUND BY THE YEARLY REPORT', { ...HOME, found: [{ ...FOUND, year_open: false }] })
    await page.press('OPEN')
    expect(page.button('ANSWER WITHOUT A PAYMENT')).toBeUndefined()
  })

  it('names the differences a settlement settles', async () => {
    const differences = [
      { exposure_no: 'EX-1', material: 'YARN', lot_no: 'L-1', site_code: 'F1', qty: 5, duty: 1, vat: 2 },
    ]
    await open(undefined, at({ from_report: true, report_id: 'r1', differences }))
    await page.press('SHOW')
    expect(page.text()).toContain('DIFFERENCES IT SETTLES')
    await page.press('CHANGE')
    expect(() => page.box('DUTY THAT IS DUE')).toThrow()
  })

  it('a new rule waits for another person', async () => {
    const waits = { ...HOME, rules: [{ ...RULE, id: 3, own: true, status: 'PROPOSED' }] }
    await open('RULES OF THE MONTHLY CHARGE', waits)
    await because('REFUSE', 'wrong rate')
    expect(server.last('rpc.fn_stl_rule_step', 'call')).toEqual({ p_id: 3, p_action: 'REFUSE', p_note: 'wrong rate' })
    await page.press('APPROVE')
    expect(server.last('rpc.fn_stl_rule_step', 'call')).toMatchObject({ p_id: 3, p_action: 'APPROVE' })
  })

  it('shows whose rule counts and what is not confirmed, and adds a rule', async () => {
    await open('RULES OF THE MONTHLY CHARGE')
    expect(page.text()).toContain('As in the declaration')
    expect(cells()).toContain('Your organization')
    await page.press('+ NEW RULE')
    await page.fill('RATE FOR A MONTH %', '1.5')
    await page.fill('WHAT IT STANDS ON', 'Law')
    await page.press('SAVE')
    expect(sent('rule_save')).toMatchObject({ month_pct: '1.5', basis: 'Law' })
  })
})
