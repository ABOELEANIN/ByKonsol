// @vitest-environment jsdom
// Customs finance as a person uses the page: figures side by side, payments with receipts, the value of a line, versions, decisions and duties.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Finance } from '@/features/finance'
import {
  changesOf,
  type Decision,
  type File,
  figuresForm,
  type Home,
  payForm,
  type Row,
  type Rules,
  sumOf,
  type Tax,
  valueForm,
  valueTotal,
  varianceOf,
  type Version,
  withTax,
} from '@/features/finance/lib/finance'
import { guaranteeStatus } from '@/features/claims/lib/claims'
import { chargeForm, chargePayload, partKey } from '@/features/landed/lib/landed'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend } = vi.hoisted(() => ({ backend: { is: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }
const inRow = (says: string, name: string) =>
  act(async () => {
    const rows = [...page.at.querySelectorAll('tr')].filter(r => r.textContent?.includes(says))
    const button = rows.flatMap(r => [...r.querySelectorAll('button')]).find(b => b.textContent === name)
    if (!button) throw new Error(`No "${name}" beside "${says}"`)
    button.click()
  })

const tax = (code: string, more: Partial<Tax> = {}): Tax => ({
  ...{ tax: code, estimate: 100, broker: null, customs: null, paid: null, base: 1000, rate: 10 },
  ...{ broker_row: null, customs_row: null, ...more },
})
const lineOf = { id: 'l1', line: 1, item: 'TILE', name: 'Tiles', hs: '690721', origin: 'CN', value: 1000 }
const said = (value: number, more: object = {}) => ({
  ...{ regime: 'HOME_USE', currency: 'USD', lines: [{ line: 1, hs: '690721', value }] },
  ...more,
})
const version = (no: number, value: number, more: Partial<Version> = {}): Version => ({
  ...{ no, at: '2026-12-20T10:00:00Z', by: no === 1 ? 'Mona' : null, paper: null, reason: null, said: said(value) },
  ...more,
})
const file = (more: Partial<File> = {}): File => ({
  ...{ id: 'd1', no: 'ICD-1', status: 'ASSESSED', regime: 'HOME_USE', currency: 'EGP', value_currency: 'USD', fx: 50 },
  ...{ shipment_id: 's1', shipment: 'FIN-1', tariff: 'EG 2026', suspended: false, whole_value: null },
  lines: [
    {
      ...lineOf,
      remedies: [
        { kind: 'SAFEGUARD', rate: 10, whole: false, goods: 'Only glazed', decision: 'D-2' },
        { kind: 'ANTI_DUMPING', rate: 20, whole: true, goods: 'All', decision: 'D-1' },
      ],
      taxes: [
        tax('DUTY', {
          ...{ broker: 90, customs: 120, paid: 50 },
          broker_row: { base: 900, rate: 10, on: '2026-12-20', reference: 'B-7' },
          customs_row: { base: 1200, rate: 10, on: '2026-12-21', reference: 'C-7' },
        }),
        tax('VAT', { rate: null }),
      ],
    },
  ],
  values: [
    {
      ...{ id: 'v1', line: 'l1', line_no: 1, item: 'TILE', name: null, method: 2, method_why: 'No sale', note: null },
      ...{ currency: 'USD', declared: 1000, total: 950 },
      parts: [
        { kind: 'PRICE', amount: 1000, paper: null },
        { kind: 'DISCOUNT', amount: 50, paper: 'N-1' },
      ],
    },
  ],
  payments: [
    { id: 'p1', receipt: 'R-1', on: '2026-12-22', currency: 'EGP', amount: 50, by: 'Mona', undone_why: null },
    { id: 'p0', receipt: 'R-0', on: null, currency: 'EGP', amount: 5, by: null, undone_why: 'Typed twice' },
  ],
  versions: [version(1, 900), version(2, 1000, { paper: 'CUS-1', reason: 'Weighed again' })],
  ...more,
})
const row = (id: string, more: Partial<Row> = {}): Row => ({
  ...{ id, no: id, shipment_id: 's1', shipment: 'FIN-1', status: 'ASSESSED', regime: 'HOME_USE', currency: 'EGP' },
  ...{ on: '2026-12-20', assessed: false, estimate: 200, broker: 90, customs: 120, paid: 50 },
  ...{ suspended: null, recoverable: null, variance: -50, ...more },
})
const decision = (id: string, state: Decision['state'], more: Partial<Decision> = {}): Decision => ({
  ...{ id, item: id, name: 'Tiles', hs: '690721', rule: 1, made_by: 'OWN', reason: 'Glazed', evidence: 'Sheet 7' },
  ...{ on: '2026-12-01', until: null, by: null, state, ended_why: null, other: null, ...more },
})
const home = (more: Partial<Home> = {}): Home => ({
  ...{ may: true, may_approve: true, super: true },
  rows: [row('d1'), row('d2', { no: null, shipment: null, on: null, customs: null, variance: 30, assessed: false })],
  decisions: [
    decision('TILE', 'DRAFT', { other: ['690722'] }),
    decision('BOLT', 'APPROVED', { by: 'Mona', until: '2027-12-01' }),
    decision('OLD', 'ENDED', { ended_why: 'Goods changed' }),
  ],
  ...more,
})
const rules: Rules = {
  remedies: [
    {
      ...{ id: 'r1', kind: 'ANTI_DUMPING', hs: '6907', origin: 'CN', rate: 20, whole: true, goods: 'Tiles' },
      ...{ decision: 'D-1', source: null, from: '2026-01-01', to: null },
    },
    {
      ...{ id: 'r2', kind: 'SAFEGUARD', hs: '7318', origin: null, rate: 10, whole: false, goods: 'Steel bolts' },
      ...{ decision: 'D-2', source: 'Gazette', from: '2026-01-01', to: '2028-01-01' },
    },
  ],
  versions: [{ id: 't1', name: 'EG 2026', source: null, from: '2026-01-01', note: null }],
}
const show = async (answer: unknown = home(), one: unknown = file(), declaration?: string) => {
  server = fakeDb({ 'rpc.fn_finance_home': answer, 'rpc.fn_finance_file': one, 'rpc.fn_finance_rules': rules })
  backend.is = server.db
  page = await partOf(Finance, { declaration })
}
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00Z') }))
afterEach(async () => {
  await page?.leave()
  vi.useRealTimers()
})

describe('the sums', () => {
  it('compares the estimate with what was paid, or with the assessment while nothing is paid', () => {
    expect(varianceOf({ estimate: 100, customs: 120, paid: 90 })).toBe(-10)
    expect(varianceOf({ estimate: 100, customs: 120, paid: null })).toBe(20)
    expect(varianceOf({ estimate: null, customs: 5, paid: null })).toBe(5)
    expect(varianceOf({ estimate: 100, customs: null, paid: null })).toBeNull()
  })
  it('leaves a sum empty while nobody entered a figure', () => {
    expect(sumOf(file().lines, 'estimate')).toBe(200)
    expect(sumOf([{ ...file().lines[0], taxes: [tax('VAT')] }], 'paid')).toBeNull()
  })
  it('fills in what customs assessed and is not paid yet', () => {
    expect(payForm(file()).rows.map(r => [r.tax, r.left, r.amount])).toEqual([
      ['DUTY', 70, '70'],
      ['VAT', null, ''],
    ])
  })
  it('starts from the earlier paper, and adds a tax once', () => {
    const f = figuresForm(file(), 'CUSTOMS')
    expect(f).toMatchObject({ on: '2026-12-21', reference: 'C-7' })
    expect(f.rows[0]).toMatchObject({ base: '1200', rate: '10', amount: '120' })
    expect(figuresForm(file({ lines: [{ ...file().lines[0], taxes: [] }] }), 'BROKER')).toMatchObject({
      ...{ on: '2026-12-24', reference: '', rows: [] },
    })
    const more = withTax(f.rows, file().lines, 'EXCISE')
    expect(withTax(more, file().lines, 'EXCISE')).toHaveLength(3)
  })
  it('takes deductions off the price, and begins with the declared value', () => {
    const [l] = file().lines
    expect(valueTotal(valueForm(l, file().values[0]).parts)).toBe(950)
    expect(valueTotal(valueForm(l).parts)).toBe(1000)
  })
  it('names what a version changed, also a line that came or went', () => {
    expect(changesOf(version(1, 900), undefined)).toEqual([])
    expect(changesOf(version(2, 1000), version(1, 900))).toEqual([
      { line: 1, what: 'CUSTOMS VALUE', was: '900', now: '1000' },
    ])
    const gone = version(2, 0, { said: { ...said(0), regime: 'DRAWBACK', lines: [] } })
    expect(changesOf(gone, version(1, 900)).map(c => [c.line, c.what, c.now])).toEqual([
      [null, 'CUSTOMS REGIME', 'DRAWBACK'],
      [1, 'HS CODE', '—'],
      [1, 'CUSTOMS VALUE', '—'],
    ])
  })
  it('knows the four statuses of a guarantee', () => {
    const at = (g: object) =>
      guaranteeStatus({ ended_on: null, last_day: null, moves: [], ...g } as never, '2026-12-24')
    expect(at({})).toBe('Active')
    expect(at({ ended_on: '2026-12-01', last_day: '2026-01-01' })).toBe('Closed')
    expect(at({ last_day: '2026-12-23' })).toBe('Expired')
    expect(at({ moves: [{ kind: 'RELEASE', reversed: false }] })).toBe('Partially released')
    expect(at({ moves: [{ kind: 'RELEASE', reversed: true }] })).toBe('Active')
  })
  it('sends a cost to the goods of one invoice', () => {
    const form = { ...chargeForm({ charges: [], lots: [] } as never, '2026-12-24') }
    const sentTo = chargePayload('C-1', { ...form, lot: partKey({ of: 'INVOICE', id: 'i1', no: 'INV' }) })
    expect(sentTo).toMatchObject({ of: 'INVOICE', of_id: 'i1' })
  })
})

describe('the page', () => {
  it('says why nothing is shown, and that customs is off', async () => {
    await show(NO)
    expect(page.text()).toContain('Not allowed')
    await page.leave()
    await show({ super: false })
    expect(page.text()).toContain('Customs is switched off for this organization.')
  })
  it('shows every figure side by side, and the file that a link names', async () => {
    await show(home(), file(), 'd1')
    for (const text of ['Assessed in part', 'DECLARATION WITHOUT A NUMBER', 'Only glazed', 'B-7 · C-7', 'EG 2026'])
      expect(page.text()).toContain(text)
    for (const text of ['Taken back', 'Typed twice', 'Differs', 'First version', 'CUS-1', '900 / 1000'])
      expect(page.text()).toContain(text)
    await inRow('d1', 'CLOSE')
    expect(page.text()).not.toContain('First version')
    await inRow('d1', 'OPEN')
    expect(page.text()).toContain('First version')
  })
  it('shows an empty list, and an empty file without buttons for a reader', async () => {
    await show(home({ rows: [] }))
    expect(page.text()).toContain('No import declaration yet.')
    await page.leave()
    const empty = file({ payments: [], versions: [], values: [], tariff: null, whole_value: 'w1', no: null })
    await show(home({ may: false }), empty, 'd1')
    for (const text of ['No payment has its own receipt yet.', 'one valuation for all its lines', 'The first version'])
      expect(page.text()).toContain(text)
    expect(page.text()).not.toContain('+ PAYMENT')
  })
  it('enters the assessment of customs, with a tax that nobody estimated', async () => {
    await show(home(), file(), 'd1')
    await page.press('ASSESSMENT OF CUSTOMS')
    await page.fill('NUMBER OF THE PAPER', 'C-8')
    await page.fill('DAY', '2026-12-23')
    await page.fill('ADD A TAX', 'EXCISE')
    await page.type('121', '[aria-label=AMOUNT]')
    await page.type('1210', '[aria-label=BASE]')
    await page.type('10', '[aria-label=RATE]')
    await page.press('SAVE')
    expect(sent('fn_finance_figures_save').p).toMatchObject({
      ...{ declaration: 'd1', stage: 'CUSTOMS', on: '2026-12-23', reference: 'C-8' },
      rows: [{ tax: 'DUTY', amount: '121', base: '1210' }, { tax: 'VAT' }, { tax: 'EXCISE', amount: '' }],
    })
  })
  it('enters a payment and takes one back, and keeps the window when the database refuses', async () => {
    await show(home(), file(), 'd1')
    await page.press('+ PAYMENT')
    await page.fill('CUSTOMS RECEIPT', 'R-2')
    await page.fill('DAY', '2026-12-24')
    await page.type('60', '[aria-label=AMOUNT]')
    server.answers['rpc.fn_finance_pay'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    expect(page.box('CUSTOMS RECEIPT').value).toBe('R-2')
    delete server.answers['rpc.fn_finance_pay']
    await page.press('SAVE')
    expect(sent('fn_finance_pay').p).toMatchObject({ receipt: 'R-2', rows: [{ tax: 'DUTY', amount: '60' }, {}] })
  })
  it('builds the value of a line with the paper of each part', async () => {
    await show(home(), file({ values: [] }), 'd1')
    await page.press('BUILD THE VALUE')
    await page.fill('METHOD', '3')
    await page.fill('WHY NOT THE METHODS BEFORE', 'No identical goods')
    await page.type('980', '[aria-label=AMOUNT]')
    await page.type('INV-1', '[aria-label=PAPER]')
    await page.press('SAVE')
    expect(sent('fn_finance_value_save').p).toMatchObject({
      ...{ line: 'l1', method: '3', method_why: 'No identical goods' },
      parts: expect.arrayContaining([{ kind: 'PRICE', amount: '980', paper: 'INV-1' }]),
    })
  })
  it('enters the figures of the broker, and a value that agrees', async () => {
    const same = { ...file().values[0], total: 1000, method_why: null }
    await show(home(), file({ values: [same] }), 'd1')
    expect(page.text()).toContain('Agrees')
    await page.press('FIGURES OF THE BROKER')
    await page.press('SAVE')
    expect(sent('fn_finance_figures_save').p).toMatchObject({ stage: 'BROKER', reference: 'B-7' })
  })
  it('decides about an HS code, approves it and shows other codes', async () => {
    await show()
    await page.press('HS CODE DECISIONS (3)')
    for (const text of ['690722', 'Goods changed', 'Waits for approval', 'Rule 1']) expect(page.text()).toContain(text)
    await inRow('TILE', 'APPROVE')
    expect(sent('fn_finance_hs_save').p).toEqual({ id: 'TILE', action: 'APPROVE' })
    await inRow('TILE', 'EDIT')
    await page.fill('REASON', 'Glazed clay')
    await page.press('SAVE')
    expect(sent('fn_finance_hs_save').p).toMatchObject({ id: 'TILE', reason: 'Glazed clay', rule: '1', until: '' })
    await page.press('+ NEW DECISION')
    expect(page.box('EVIDENCE').value).toBe('')
  })
  it('shows a reader the decisions without buttons', async () => {
    await show(home({ may: false, decisions: [decision('TILE', 'DRAFT')] }))
    await page.press('HS CODE DECISIONS (1)')
    expect(page.text()).not.toContain('APPROVE')
    await page.leave()
    await show(home({ decisions: [] }))
    await page.press('HS CODE DECISIONS (0)')
    expect(page.text()).toContain('No decision yet.')
  })
  it('lets the Portal Super Admin change extra duties and versions of the tariff', async () => {
    await show()
    await page.press('TARIFF AND EXTRA DUTIES')
    for (const text of ['All countries', 'Only some goods', 'Steel bolts']) expect(page.text()).toContain(text)
    await inRow('Steel bolts', 'EDIT')
    await page.fill('RATE IN PERCENT', '12')
    await page.press('SAVE')
    expect(sent('fn_finance_rule_save').p).toMatchObject({ list: 'REMEDY', id: 'r2', rate: '12', whole: 'false' })
    await page.press('+ NEW VERSION')
    await page.fill('NAME', 'EG 2027')
    await page.press('SAVE')
    expect(sent('fn_finance_rule_save').p).toMatchObject({ list: 'TARIFF', id: '', name: 'EG 2027' })
    await inRow('EG 2026', 'EDIT')
    expect(page.box('NAME').value).toBe('EG 2026')
  })
  it('tells when the lists cannot be read', async () => {
    await show(home({ super: false }))
    server.answers['rpc.fn_finance_rules'] = NO
    await page.press('TARIFF AND EXTRA DUTIES')
    expect(page.text()).toContain('Not allowed')
  })
})
