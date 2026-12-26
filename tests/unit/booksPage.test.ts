// @vitest-environment jsdom
// CHECK AGAINST THE BOOKS as a person uses it: the amounts, the exchange differences with their entries, the rules.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, csv } = vi.hoisted(() => ({ client: { db: {} as object }, csv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv: csv }))
import { BooksClient } from '@/features/books/components/BooksClient'
import { forTheBooks, pending, type Difference, type Entry, type Part, type Rule } from '@/features/books/lib/books'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>> | undefined
beforeEach(() => void vi.clearAllMocks())
afterEach(async () => {
  await page?.leave()
  page = undefined
})
const NO = { error: { message: 'Not allowed' } }
const call = (fn: string) => (server.last(`rpc.fn_${fn}`, 'call') as { p: Record<string, unknown> }).p

const DIFF: Difference = {
  ...{ settlement_id: 's1', settlement_no: 'ST-1', source: 'PAID', kind: 'PAYMENT', happened_on: '2026-02-01' },
  ...{ reference: 'R-1', source_amount: 1000, source_currency: 'EGP', rate_books: 0.021, rate_then: 0.02 },
  ...{ amount: -1, currency: 'USD', rule: true, small: false, booked: null },
}
const ENTRY: Entry = {
  ...{ ...DIFF, id: 'e1', amount: -1, debit_account: '6100', credit_account: '2100', booked_on: '2026-02-28' },
  ...{ status: 'PREPARED', entry_no: null, reverses_id: null, taken_back: false, note: null, by: 'Mona' },
  ...{ decider: null, misfit: null, changed: false },
}
const RULE: Rule = {
  ...{ id: 'r1', valid_from: '2026-01-01', loss_account: '6100', gain_account: '7100', other_account: '2100' },
  ...{ booked_when: 'MONTH_END', smallest: 0.01, basis: 'Letter 4', status: 'PROPOSED', decided_why: null },
  ...{ by: 'Mona', decider: null },
}
const PART: Part = {
  ...{ adjustment_id: 'a1', adjustment_no: 'AD-1', declaration_no: 'ICD-1', line_no: 1, code: 'DUTY' },
  ...{ source_amount: 500, source_currency: 'EGP', amount: 10, currency: 'USD', account: '1400' },
  ...{ answered_on: '2026-02-03', entry_no: 'J-9', in_books: 8, needed: 10, state: 'DIFFERENT' },
}
const home = (entry: Partial<Entry> = {}, difference: Partial<Difference> = {}) => ({
  ...{ rules: [RULE], parts: [PART, { ...PART, adjustment_id: 'a2', declaration_no: 'ICD-2', state: 'FITS' }] },
  ...{ differences: [{ ...DIFF, ...difference }], entries: [{ ...ENTRY, ...entry }] },
})
async function open(tab: string, h: object = home()) {
  server = fakeDb({ 'rpc.fn_books_home': h })
  client.db = server.db
  page = await partOf(BooksClient, {})
  if (tab) await page.press(tab)
  return page
}

describe('check against the books', () => {
  it('names the reason a difference cannot be booked yet', () => {
    expect(pending(DIFF)).toBe('')
    expect(pending({ ...DIFF, booked: -1 })).toBe('It has its entry')
    expect(pending({ ...DIFF, amount: null })).toContain('No approved exchange rate')
    expect(pending({ ...DIFF, amount: 0 })).toBe('No difference')
    expect(pending({ ...DIFF, rule: false })).toContain('no approved rule')
    expect(pending({ ...DIFF, small: true })).toBe('Too small to book')
  })

  it('an approved entry goes to the accounting program with the same amount on both sides', () => {
    expect(forTheBooks([ENTRY])).toEqual([])
    const rows = forTheBooks([{ ...ENTRY, status: 'APPROVED' }])
    expect(rows.map(r => [r.ACCOUNT, r.DEBIT, r.CREDIT])).toEqual([
      ['6100', 1, 0],
      ['2100', 0, 1],
    ])
  })

  it('finds the amounts by result and words, and gives them as a file', async () => {
    const p = await open('')
    await p.type('DIFFERENT', '[aria-label="Result"]')
    expect(p.text()).toContain('ICD-1')
    expect(p.text()).not.toContain('ICD-2')
    await p.press('DOWNLOAD')
    expect(csv.mock.calls[0]?.[1]).toMatchObject([
      { DECLARATION: 'ICD-1', ACCOUNT: '1400', RESULT: 'Different in the books' },
    ])
    await p.type('nothing', '[aria-label="Search"]')
    expect(p.text()).toContain('No amounts here.')
  })

  it('takes an entry from prepared to checked, and back only with a reason', async () => {
    const p = await open('EXCHANGE DIFFERENCES')
    await p.press('PREPARE THE ENTRY')
    expect(call('fx_book')).toEqual({ settlement_id: 's1', source: 'PAID' })
    await p.press('WITHDRAW')
    await p.type('twice', '[aria-label="Reason"]')
    await p.press('WITHDRAW')
    expect(call('fx_entry_step')).toEqual({ id: 'e1', action: 'WITHDRAW', note: 'twice' })
    server.answers['rpc.fn_books_home'] = home({ status: 'APPROVED' })
    await p.press('APPROVE')
    await p.press('WRITTEN IN THE BOOKS')
    await p.fill('NUMBER OF THE ENTRY IN THE BOOKS', 'J-10')
    server.answers['rpc.fn_books_home'] = home({ status: 'POSTED', misfit: 'PERIOD', changed: true })
    await p.press('SAVE')
    expect(call('fx_entry_step')).toMatchObject({ id: 'e1', action: 'POSTED', reference: 'J-10' })
    expect(p.text()).toContain('The entry is in another month')
    expect(p.text()).toContain('The difference has changed since')
    await p.press('CHECKED AGAINST THE BOOKS')
    expect(call('fx_entry_step')).toEqual({ id: 'e1', action: 'RECONCILED', note: '' })
  })

  it('a rule of Finance names its accounts and its paper, and is approved by somebody', async () => {
    const p = await open('RULES OF FINANCE')
    await p.press('APPROVE')
    expect(call('fx_rule_step')).toEqual({ id: 'r1', action: 'APPROVE', note: '' })
    server.answers['rpc.fn_fx_rule_step'] = NO
    await p.press('APPROVE')
    expect(p.text()).toContain('Not allowed')
  })

  it('says why nothing can be shown', async () => {
    const p = await open('', NO)
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_books_home'] = { rules: [], differences: [], entries: [], parts: [] }
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('No amounts here.')
  })
})
