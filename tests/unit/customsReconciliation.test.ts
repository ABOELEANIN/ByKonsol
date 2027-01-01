// @vitest-environment jsdom
// Customs reconciliation as a person uses the page: eleven lines, the lines of one of them, and the statement of the bank.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Reconciliation } from '@/features/reconciliation'
import {
  type Home,
  many,
  money,
  NAMES,
  pageOf,
  type Row,
  STATUSES,
  summaryOf,
} from '@/features/reconciliation/lib/reconciliation'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend } = vi.hoisted(() => ({ backend: { is: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const sent = () => (server.last('rpc.fn_guarantee_statement_save', 'call') as { p: Record<string, unknown> }).p
const inRow = (says: string, name: string) =>
  act(async () => {
    const rows = [...page.at.querySelectorAll('tr')].filter(r => r.textContent?.includes(says))
    const button = rows.flatMap(r => [...r.querySelectorAll('button')]).find(b => b.textContent === name)
    if (!button) throw new Error(`No "${name}" beside "${says}"`)
    button.click()
  })
const row = (code: string, status: string, more: Partial<Row> = {}): Row => ({
  ...{ code, part: 'LINE', ref: `${code}-1`, item: null, status, quantity: null, uom: null, amount: null },
  ...{ currency: null, due: null, n: null, of: 'x', ...more },
})
const home = (more: Partial<Home> = {}): Home => ({
  ...{ may: true, today: '2027-01-01', on: ['TAD', 'GUA', 'BOM'] },
  rows: [
    row('TAD', 'OPEN', { quantity: 10, uom: 'KG', amount: 100.5, currency: 'EGP', due: '2026-12-01' }),
    row('TAD', 'OPEN', { ref: 'TAD-2', quantity: 5, uom: 'KG', amount: 20, currency: 'EGP', due: '2027-02-01' }),
    row('TAD', 'SUBMITTED', { ref: 'TAD-3', quantity: 2, uom: 'PCS', n: 3, due: null }),
    row('TAD', 'DISCHARGED', { ref: 'TAD-4', quantity: 99, uom: 'KG' }),
    row('GUA', 'DOCUMENTS', { part: 'GUARANTEE', ref: 'G-1 · Bank', amount: 300, currency: 'EGP', of: 'g1' }),
  ],
  statements: [
    { id: 's1', guarantee: 'g1', on: '2026-12-20', used: 250, ours: 300, reference: 'B-1', note: 'Mail', by: 'Mona' },
    { id: 's2', guarantee: 'g1', on: '2026-11-20', used: 300, ours: 300, reference: 'B-0', note: null, by: null },
  ],
  ...more,
})

describe('the sums', () => {
  it('knows eleven reconciliations and fifteen statuses', () => {
    expect(Object.keys(NAMES)).toHaveLength(11)
    expect(NAMES.FIN.code).toBe('CFN')
    expect(Object.keys(STATUSES)).toHaveLength(15)
  })
  it('adds only what has the same unit or currency, and only what is open', () => {
    expect(summaryOf('TAD', home().rows, '2027-01-01')).toEqual({
      ...{ code: 'TAD', open: 3, closed: 1, late: 1, due: '2026-12-01' },
      ...{ quantities: ['15 KG', '2 PCS'], amounts: ['120.50 EGP'] },
      statuses: [
        { status: 'OPEN', n: 2 },
        { status: 'SUBMITTED', n: 1 },
      ],
    })
    expect(summaryOf('BOM', home().rows, '2027-01-01')).toMatchObject({ open: 0, due: null, statuses: [] })
  })
  it('writes numbers in one way', () => {
    expect(money(null, 'EGP')).toBe('')
    expect(money(1234.5, null)).toBe('1,234.50')
    expect(many(1.25, 'KG')).toBe('1.25 KG')
    expect(many(null, 'KG')).toBe('')
  })
  it('opens the page that does the work', () => {
    expect(pageOf(row('TAD', 'OPEN', { part: 'SETTLEMENT' }))).toBe('/customs/settlements')
    expect(pageOf(row('BWH', 'OPEN', { part: 'COUNT' }))).toBe('/customs/warehouses?tab=COUNTS')
    expect(pageOf(row('TMP', 'OPEN', { of: 'd1' }))).toBe('/customs/finance?declaration=d1')
    expect(pageOf(row('FIN', 'OPEN', { part: 'BOOKS' }))).toBe('/customs/books')
  })
})

describe('the page', () => {
  beforeEach(async () => {
    server = fakeDb({ 'rpc.fn_reconciliation': home(), 'rpc.fn_guarantee_statement_save': 's3' })
    backend.is = server.db
    page = await partOf(Reconciliation, {})
  })
  afterEach(() => page.leave())

  it('shows only what is switched on, and the open lines of one', async () => {
    expect(page.at.querySelectorAll('tbody tr')).toHaveLength(3)
    await inRow('Temporary admission', 'LINES')
    expect(page.text()).toContain('3 lines differ or are not counted')
    expect(page.text()).not.toContain('TAD-4')
    await page.press('Show closed lines too')
    expect(page.text()).toContain('TAD-4')
    await inRow('Temporary admission', 'CLOSE')
    expect(page.text()).not.toContain('TAD-4')
    await inRow('Production orders', 'LINES')
    expect(page.text()).toContain('Nothing is open.')
  })
  it('enters and takes back the statement of the bank', async () => {
    await inRow('Guarantees', 'LINES')
    expect(page.text()).toContain('-50.00 EGP')
    expect(page.text()).toContain('Agrees')
    await inRow('G-1', '+ STATEMENT')
    await page.fill('USED, AS THE BANK SAYS', '300')
    await page.fill('NUMBER OF THE PAPER', 'B-2')
    await page.press('SAVE')
    expect(sent()).toMatchObject({ guarantee: 'g1', used: '300', reference: 'B-2' })
    await inRow('B-1', 'TAKE BACK')
    await page.type('Wrong', '[aria-label=Reason]')
    await inRow('B-1', 'TAKE BACK')
    expect(sent()).toEqual({ id: 's1', undo: 'Wrong' })
    server.answers['rpc.fn_guarantee_statement_save'] = { error: { message: 'Not allowed' } }
    await inRow('G-1', '+ STATEMENT')
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
  })
})

describe('the page without rights or data', () => {
  const open = async (answer: unknown) => {
    backend.is = fakeDb({ 'rpc.fn_reconciliation': answer }).db
    page = await partOf(Reconciliation, {})
  }
  afterEach(() => page.leave())
  it('has no buttons for a person who only sees', async () => {
    await open(home({ may: false, statements: [] }))
    await inRow('Guarantees', 'LINES')
    expect(page.text()).toContain('No statement yet.')
    expect(page.text()).not.toContain('+ STATEMENT')
  })
  it('says so when customs is off', async () => {
    await open({})
    expect(page.text()).toContain('switched off')
  })
  it('says so when there is no answer', async () => {
    await open({ error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
  })
})
