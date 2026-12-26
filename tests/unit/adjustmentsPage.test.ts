// @vitest-environment jsdom
// LANDED COST ADJUSTMENTS as a person uses it: the cost before and after, where the change belongs, Finance, reports.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { act } from 'react'
import { partOf } from './support/part'

const { client, saved, listed, printed } = vi.hoisted(() => ({
  client: { db: {} as object },
  saved: vi.fn(),
  listed: vi.fn(),
  printed: vi.fn(),
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ saveBlob: saved, downloadCsv: listed }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
import { AdjustmentsClient } from '@/features/adjustments'
import type { Adjustment, Home, Lot, Rate, Waiting } from '@/features/adjustments/lib/adjustments'
import { reportParts, summary } from '@/features/adjustments/lib/report'
import { entriesOf, fits, toBook } from '@/features/adjustments/lib/books'
import { beforeAfter, grouped, placed, rateText, totals, wholeOf } from '@/features/adjustments/lib/sums'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>> | undefined
const see = () => {
  if (!page) throw new Error('No page')
  return page
}
beforeEach(() => void vi.clearAllMocks())
afterEach(async () => {
  await page?.leave()
  page = undefined
})
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => server.last(`rpc.fn_lca_${fn}`, 'call') as Record<string, unknown>
const cells = () => [...see().at.querySelectorAll('td')].map(td => td.textContent)

// The example of the programme: 1,000 units that cost 1,000,000; customs asks for 100,000 duty, 18,000 and 2,520 VAT
const LOT: Lot = {
  ...{ item_code: 'YARN', lot_no: 'L-1', name: 'Cotton yarn', site_code: 'CAIRO', supplier: 'Mill', order_ref: 'PO-1' },
  ...{ uom: 'KG', qty: 1000, base_total: 1000000, earlier: 0, capitalised: 100000, by_hand_why: null },
  original: {
    ...{ goods: 900000, stock_charges: 100000, expenses: 0, total: 1000000, per_unit: 1000 },
    ...{ kept_on: '2026-12-01', invoice_value: 18000, invoice_currency: 'USD', fx_rate: 50 },
  },
  amounts: { DUTY_PRINCIPAL_DUE: 100000 },
  places: { RAW: 20000, WIP: 10000, PRODUCTS: 30000, SOLD: 38000, SCRAPPED: 2000, OTHER: 0 },
  ...{ raw_qty: 200, wip_qty: 100, made_qty: 300, sold_qty: 180, exported_qty: 200, scrapped_qty: 20, other_qty: 0 },
}
const A: Adjustment = {
  ...{ id: 'a1', adjustment_no: 'LC-1', version: 1, line_id: 'l1', settlement_id: 's1', cause: 'TAD_SETTLEMENT' },
  ...{ currency: 'EGP', booked_on: '2026-12-20', reference: 'AS-1', reason: 'Too much used', status: 'DRAFT' },
  ...{ finance_person: 'u2', answer_by: '2027-01-05', reverses_id: null, reverses: null, reversed_by: null },
  ...{ mine: true, to_me: false, approved_on: null, prepared: 'Mona', reviewer: null, approver: null },
  ...{ finance: 'Sara', organization: 'Nile', year: '2026', declaration_no: 'ICD-1', line_no: 1 },
  ...{ registered_on: '2026-01-10', regime: 'TEMP_ADMISSION', hs_code: '520512', description: 'Cotton yarn' },
  ...{ imported: 1000, import_uom: 'KG', customs_value: 18000, value_currency: 'USD', fx_rate: 50, pof: 'Cairo' },
  ...{ pod: 'Alexandria', invoices: 'INV-1', shipment: 'SH-1', duty: 200000, vat: 28000 },
  settlement: {
    ...{ settlement_no: 'ST-1', cause: 'Too much used', qty: 120, uom: 'KG', assessment_no: 'AS-1', paid: 'PAID' },
    calc: {
      ...{ from: '2026-01-10', until: '2026-12-10', month_pct: 1.5, part_month: 'FULL', charge: 18000, vat_pct: 14 },
      parts: [{ amount: 100000, from: '2026-01-10', until: '2026-12-10', months: 12, charge: 18000, paid: false }],
      ...{ vat_from: 'RULE', vat: 2520, additional: 20520, total: 120520 },
    },
    used: { accepted: 880, actual: 1000, excess: 120, norms: 'ICA-7' },
  },
  parts: [
    {
      code: 'DUTY_PRINCIPAL_DUE',
      amount: 100000,
      source_amount: 2000,
      accounting: 'COST_OF_GOODS',
      account: '1310',
      basis: 'IAS 2',
    },
    {
      code: 'ADDITIONAL_CUSTOMS_CHARGE',
      amount: 18000,
      source_amount: 360,
      accounting: 'EXPENSE',
      account: '5400',
      basis: null,
    },
    {
      code: 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE',
      amount: 2520,
      source_amount: 50.4,
      accounting: 'RECEIVABLE',
      account: null,
      basis: null,
    },
  ],
  lots: [LOT],
  events: [{ id: 1, action: 'PREPARED', happened_on: '2026-12-20', reference: 'R-1', note: 'first', by: 'Mona' }],
  notices: [
    { nr: 2, kind: 'REMINDER', sent_on: '2026-12-22', error: 'Nobody can be told', people: null },
    { nr: 1, kind: 'FIRST', sent_on: '2026-12-20', error: null, people: 'Sara' },
  ],
  ...{ books_total: 120520, books: null, checks: [], fx_differences: [], source_currency: 'EGP', book_rate: null },
  ...{ fx_how: null, fx_on: null, fx_source: null, fx_rounding: 0 },
  papers: [],
}
const W: Waiting = {
  ...{ settlement_id: 's2', settlement_no: 'ST-2', line_id: 'l1', cause: 'More duty', assessment_no: 'AS-2' },
  ...{ declaration_no: 'ICD-1', line_no: 1, regime: 'TEMP_ADMISSION', currency: 'EGP', qty: 5, uom: 'KG' },
  amounts: {
    ...{ DUTY_PRINCIPAL_DUE: 700, ADDITIONAL_CUSTOMS_CHARGE: 10, VAT_ON_ADDITIONAL_CUSTOMS_CHARGE: null },
    ...{ OTHER_DUTY_ADJUSTMENT: 0, OTHER_VAT_ADJUSTMENT: 0 },
  },
  ...{ prepared: false, job: null },
}
const HOME: Home = {
  rates: [],
  ...{ organization: 'o1', currency: 'EGP', people: [{ id: 'u2', name: 'Sara' }], adjustments: [A], waiting: [W] },
  books: [],
  lines: [
    {
      ...{ line_id: 'l1', declaration_no: 'ICD-1', line_no: 1, description: 'Cotton yarn', regime: 'TEMP_ADMISSION' },
      ...{ registered_on: '2026-01-10', currency: 'EGP', lots: [LOT] },
    },
  ],
}
const at = (a: Partial<Adjustment>) => ({ ...HOME, adjustments: [{ ...A, ...a }] })
async function open(tab?: string, home: object = HOME) {
  server = fakeDb({ 'rpc.fn_lca_home': home })
  client.db = server.db
  page = await partOf(AdjustmentsClient, {})
  if (tab) await page.press(tab)
  return page
}
const because = async (label: string, reason: string) => {
  await see().press(label)
  await see().type(reason, '[aria-label="Reason"]')
  await see().press(label)
}

describe('the sums of an adjustment', () => {
  it('raises 1,000,000 to 1,100,000, which is 10 %, while customs asks for 120,520', () => {
    expect(beforeAfter(LOT)).toEqual({
      ...{ before: 1000000, after: 1100000, unitBefore: 1000, unitAfter: 1100, unitDifference: 100, percent: 10 },
    })
    expect(totals(A)).toEqual({ before: 1000000, change: 100000, after: 1100000, percent: 10 })
    expect(wholeOf(A)).toBe(120520)
    expect(placed(A, 'SOLD')).toBe(38000)
  })
  it('keeps an unknown cost unknown', () => {
    expect(beforeAfter({ ...LOT, base_total: null })).toMatchObject({ before: null, after: null, percent: null })
    expect(totals({ lots: [LOT, { ...LOT, base_total: null }] })).toMatchObject({ before: null, percent: null })
  })
  it('sums only what is approved, each currency for itself, a reversal against its first', () => {
    const minus = A.parts.map(p => ({ ...p, amount: -p.amount }))
    const all = grouped(
      [
        ...[A, { ...A, status: 'WITHDRAWN' as const }, { ...A, status: 'POSTED' as const }],
        ...[
          { ...A, status: 'APPROVED' as const, parts: minus },
          { ...A, status: 'CLOSED' as const, currency: 'USD' },
        ],
      ],
      a => a.regime,
    )
    expect(all).toMatchObject([
      { currency: 'EGP', count: 2, whole: 0, cost: 0 },
      { currency: 'USD', count: 1, whole: 120520, cost: 100000, expense: 18000, back: 2520, memo: 0 },
    ])
  })
})

describe('landed cost adjustments', () => {
  it('says why nothing can be shown, and what is still empty', async () => {
    const p = await open(undefined, NO)
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_lca_home'] = { ...HOME, adjustments: [], waiting: [] }
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('No adjustments yet.')
    await p.press('SETTLEMENTS NOT IN THE COST YET')
    expect(p.text()).toContain('Every accepted settlement is in the landed cost.')
    await p.press('SUMS')
    expect(p.text()).toContain('No approved adjustments yet.')
  })

  it('shows the cost before and after, and what Finance has not decided', async () => {
    const undecided = { ...A.parts[1], accounting: null } as Adjustment['parts'][number]
    const p = await open(undefined, at({ parts: [undecided], to_me: true, status: 'APPROVED' }))
    expect(cells()).toEqual(expect.arrayContaining(['1,000,000.00', '100,000.00', '1,100,000.00']))
    expect(p.text()).toContain('Waits for you')
    await p.press('SHOW')
    expect(p.text()).toContain('Finance has not decided every amount.')
    await p.press('VIEW CALCULATION')
    expect(p.text()).toContain('1,100,000.00 ÷ 1000 KG')
  })

  it('writes an adjustment by hand, with the places of a lot when a person names them', async () => {
    const p = await open()
    await p.press('+ NEW ADJUSTMENT')
    await p.fill('NUMBER OF THIS ADJUSTMENT', 'LC-9')
    await p.fill('LINE OF THE IMPORT DECLARATION', 'l1')
    await p.fill('CAUSE', 'ADDITIONAL_DUTY')
    await p.fill('REASON', 'asked later')
    await p.fill('NUMBER OF THE PAPER', 'P-9')
    await p.fill('DUTY', '500')
    server.answers['rpc.fn_lca_save'] = NO
    await p.press('SAVE')
    expect(p.text()).toContain('Not allowed')
    expect(sent('save')).toMatchObject({ p: { adjustment_no: 'LC-9', line_id: 'l1', duty: '500', places: [] } })
    await p.press('Divide the lots by hand')
    await p.fill('SOLD', '1000')
    await p.fill('WHY IT IS DIVIDED BY HAND', 'sold before the app')
    server.answers['rpc.fn_lca_save'] = 'a9'
    await p.press('SAVE')
    expect(sent('save')).toMatchObject({
      p: { places: [{ lot_no: 'L-1', sold_qty: 1000, raw_qty: 0, by_hand_why: 'sold before the app' }] },
    })
  })

  it('prepares what waits from its settlement: the amounts are those of customs', async () => {
    const p = await open('SETTLEMENTS NOT IN THE COST YET')
    expect(cells()).toContain('700.00')
    await p.press('PREPARE')
    expect(p.text()).toContain('The amounts come from the assessment of customs')
    expect(() => p.box('DUTY')).toThrow()
    await p.press('SAVE')
    expect(sent('save')).toMatchObject({
      p: { settlement_id: 's2', adjustment_no: 'LC-ST-2', cause: 'TAD_SETTLEMENT', reference: 'AS-2' },
    })
    await p.leave()
    await open('SETTLEMENTS NOT IN THE COST YET', { ...HOME, waiting: [{ ...W, prepared: true }] })
    expect(see().text()).toContain('In preparation')
  })

  it('changes a draft, with what was divided by hand', async () => {
    const p = await open(undefined, at({ settlement_id: null, lots: [{ ...LOT, by_hand_why: 'counted' }] }))
    await p.press('SHOW')
    await p.press('CHANGE')
    await p.fill('REASON', 'checked')
    await p.press('SAVE')
    expect(sent('save')).toMatchObject({
      p: { id: 'a1', reason: 'checked', duty: '2000', places: [{ by_hand_why: 'counted', raw_qty: 200 }] },
    })
  })

  it('offers only the steps that fit, up to the entry in the books', async () => {
    const p = await open()
    await p.press('SHOW')
    server.answers['rpc.fn_lca_home'] = at({ status: 'REVIEWED' })
    await p.press('REVIEWED')
    expect(sent('step')).toEqual({ p: { id: 'a1', action: 'REVIEWED', note: '' } })
    await because('BACK TO DRAFT', 'look again')
    expect(sent('step')).toEqual({ p: { id: 'a1', action: 'BACK', note: 'look again' } })
    server.answers['rpc.fn_lca_home'] = at({ status: 'APPROVED', approver: 'Omar', approved_on: '2026-12-21' })
    await p.press('APPROVE')
    expect(p.button('CHANGE')).toBeUndefined()
    expect(p.button('FINANCE DISAGREES')).toBeUndefined()
    const step = async (label: string, status: Adjustment['status'], reference?: string) => {
      await p.press(label)
      if (reference)
        await p.fill(
          label.includes('BOOKS') ? 'NUMBER OF THE ENTRY IN THE BOOKS' : 'NUMBER OF THE LETTER OR MESSAGE',
          reference,
        )
      server.answers['rpc.fn_lca_home'] = at({ status })
      await p.press('SAVE')
      expect(sent('step')).toMatchObject({ p: { action: status, ...(reference && { reference }) } })
    }
    await step('FINANCE INFORMED', 'NOTIFIED', 'M-1')
    await step('CONFIRMED BY FINANCE', 'ACKNOWLEDGED', 'M-2')
    await step('TREATMENT APPROVED BY FINANCE', 'TREATED')
    await step('WRITTEN IN THE BOOKS', 'POSTED', 'JV-1')
    expect(p.button('FINANCE DISAGREES')).toBeUndefined()
    await step('CHECKED AGAINST THE BOOKS', 'RECONCILED')
    await step('CLOSE', 'CLOSED')
    await because('REVERSE', 'customs took it back')
    expect(server.last('rpc.fn_lca_reverse', 'call')).toMatchObject({ p_note: 'customs took it back' })
  })

  it('lets Finance disagree, and withdraws a draft', async () => {
    const p = await open(undefined, at({ status: 'NOTIFIED' }))
    await p.press('SHOW')
    await because('FINANCE DISAGREES', 'it is an expense')
    expect(sent('step')).toMatchObject({ p: { action: 'DISPUTED', note: 'it is an expense' } })
    await p.leave()
    const q = await open(undefined, at({ reverses_id: 'a0', reverses: 'LC-0' }))
    await q.press('SHOW')
    expect(q.button('CHANGE')).toBeUndefined()
    server.answers['rpc.fn_lca_home'] = at({ status: 'WITHDRAWN' })
    await because('WITHDRAW', 'wrong')
    expect(sent('step')).toMatchObject({ p: { action: 'WITHDRAWN' } })
    expect(q.button('REVIEWED')).toBeUndefined()
  })

  it('sums by declaration, regime, factory and year, and gives the report to Finance', async () => {
    const p = await open('SUMS', at({ status: 'CLOSED' }))
    expect(cells()).toEqual(expect.arrayContaining(['ICD-1', 'CAIRO', '2026', 'Nile', '120,520.00', '18,000.00']))
    await p.press('PDF IN ENGLISH')
    await vi.waitFor(() => expect(printed).toHaveBeenCalledOnce())
  })
})

describe('the report for Finance', () => {
  const row = (parts: ReturnType<typeof reportParts>, title: string, name: string) =>
    parts.find(p => p.title === title)?.rows.find(r => JSON.stringify(r[0]).includes(name))
  it('leads from the declaration to the books, every row as wide as its heads', () => {
    const paper = {
      ...{ id: 'p1', kind: 'OTHER', file_name: 'letter.pdf', added_on: '2026-12-20', removed_why: null, by: 'Mona' },
    } as unknown as Adjustment['papers'][number]
    const parts = reportParts({ ...A, papers: [paper] })
    expect(parts).toHaveLength(10)
    for (const p of parts) for (const r of p.rows) expect(r).toHaveLength(p.heads.length)
    expect(row(parts, 'The settlement', 'Months that count')?.[1]).toBe('12')
    expect(row(parts, 'The settlement', 'Too much')?.[1]).toBe(120)
    // where the change belongs adds up to all that customs asked for
    expect(row(parts, 'Where the change belongs', 'Total')?.[1]).toBe(120520)
    expect(row(parts, 'The landed cost before and after', 'Total')?.slice(6, 9)).toEqual([1000000, 100000, 1100000])
  })
  it('says why the app could not prepare a change, and tries again', async () => {
    const job = { status: 'FAILED', error: 'Finance has not chosen the treatment', tries: 2, day: '2026-12-25' }
    const p = await open('SETTLEMENTS NOT IN THE COST YET', { ...HOME, waiting: [{ ...W, job }] })
    expect(p.text()).toContain('Finance has not chosen the treatment')
    await p.press('TRY AGAIN')
    expect(server.last('rpc.fn_lca_retry', 'call')).toEqual({ p_settlement: 's2' })
  })

  it('says less when there is no settlement, never something invented', () => {
    const parts = reportParts({ ...A, settlement: null, parts: [{ ...A.parts[0], accounting: null }] as never })
    expect(row(parts, 'The settlement', 'Assessment')).toBeUndefined()
    expect(JSON.stringify(parts)).toContain('Not decided yet')
    const noUse = reportParts({ ...A, settlement: A.settlement && { ...A.settlement, used: null } })
    expect(row(noUse, 'The settlement', 'Too much')).toBeUndefined()
    const all = summary([{ ...A, declaration_no: null, year: null, organization: null }, A])
    for (const p of all) for (const r of p.rows) expect(r).toHaveLength(p.heads.length)
  })
})

describe('the books', () => {
  const HEAD = ['Entry', 'DAY', 'Account', 'DEBIT', 'CREDIT', 'CURRENCY']
  it('reads the file of the accounting program and names a missing heading', () => {
    const file = [['Journal'], HEAD, ['J-1', '05/01/2026', '1300', '1,250.50', '', 'EGP'], ['', '', '', '', '', '']]
    expect(entriesOf(file)).toEqual({
      missing: '',
      rows: [
        {
          entry_no: 'J-1',
          day: '2026-01-05',
          account: '1300',
          debit: '1250.50',
          credit: '',
          currency: 'EGP',
          text: '',
          organization: '',
        },
      ],
    })
    expect(entriesOf([['ENTRY', 'DAY']]).missing).toBe('ACCOUNT, DEBIT, CREDIT, CURRENCY')
    expect(entriesOf([]).missing).toContain('ENTRY')
    // what is no amount goes on as it is: the answer then names its row
    expect(entriesOf([HEAD, ['J', 'soon', '1', '1,2', '', 'EGP']]).rows[0]).toMatchObject({ day: 'soon', debit: '1,2' })
  })
  it('gives Finance what is approved and not in the books yet, money back on the other side', () => {
    const back = { ...A.parts[0], amount: -40 }
    const noted = { ...A.parts[1], accounting: 'MEMO' as const }
    expect(toBook([A, { ...A, status: 'POSTED' }])).toEqual([])
    expect(toBook([{ ...A, status: 'TREATED', parts: [back, noted, A.parts[2]] }])).toMatchObject([
      { ADJUSTMENT: 'LC-1', ACCOUNT: '1310', DEBIT: 0, CREDIT: 40 },
      { ACCOUNT: '', DEBIT: 2520, CREDIT: 0 },
    ])
  })
  it('an entry fits only when every point of it fits', () => {
    const books = { entry_no: 'J-1', booked_on: '2026-12-21', currency: 'EGP', total: 120520 }
    const total = { what: 'TOTAL' as const, account: null, needed: '120520', shown: '120520', fits: true }
    const account = { what: 'ACCOUNT' as const, account: '1310', needed: '100000', shown: '18000', fits: false }
    expect(fits({ books, checks: [total] })).toBe(true)
    expect(fits({ books, checks: [total, account] })).toBe(false)
    expect(fits(A)).toBe(false)
  })
  const choose = async (file: File) => {
    const box = see().at.querySelector<HTMLInputElement>('[aria-label="File of the accounting program"]')
    if (!box) throw new Error('No file box')
    Object.defineProperty(box, 'files', { value: [file], configurable: true })
    await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => void (await new Promise(done => setTimeout(done, 20))))
  }
  it('reads a file in, and says what is wrong with one', async () => {
    const p = await open('BOOKS', at({ status: 'TREATED' }))
    expect(p.text()).toContain('No entries were read in yet.')
    await p.press('DOWNLOAD FOR THE ACCOUNTING PROGRAM')
    expect(listed.mock.lastCall?.[1]).toHaveLength(3)
    await choose(new File(['ENTRY,DAY\nJ-1,2026-01-05'], 'wrong.csv'))
    expect(p.text()).toContain('The file needs the headings')
    await choose(new File(['x'], 'broken.xlsx'))
    await vi.waitFor(() => expect(p.text()).toContain('This file cannot be read'), 5000)
    const text = 'ENTRY,DAY,ACCOUNT,DEBIT,CREDIT,CURRENCY\nJ-1,2026-01-05,1300,5,,EGP\nJ-1,2026-01-05,2100,,5,EGP'
    server.answers['rpc.fn_books_import'] = { entries: 1, known: 0 }
    await choose(new File([text], 'books.csv'))
    expect(server.last('rpc.fn_books_import', 'call')).toMatchObject({
      p: { file_name: 'books.csv', rows: [{ entry_no: 'J-1', debit: '5' }, { credit: '5' }] },
    })
    expect(p.text()).toContain('The entries were read in')
  })
  it('shows the entries, the messages to Finance and that a typed number proves nothing', async () => {
    const books = [
      {
        ...{ entry_no: 'J-7', booked_on: '2026-12-21', currency: 'EGP', total: 60, file: 'b.csv', by: 'Sara' },
        ...{
          read_on: '2026-12-22',
          adjustment_no: null,
          lines: [{ account: '1300', debit: 60, credit: 0, text: 'x' }],
        },
      },
    ]
    const p = await open('BOOKS', { ...at({ status: 'POSTED' }), books })
    expect(p.text()).toContain('No adjustment names it')
    await p.press('ADJUSTMENTS')
    await p.press('SHOW')
    expect(p.text()).toContain('Nobody can be told')
    expect(p.text()).toContain('First message')
    expect(p.text()).toContain('The number of the entry was typed.')
    await p.press('CHECKED AGAINST THE BOOKS')
    expect(() => p.box('NUMBER OF')).toThrow()
  })
})

describe('another currency than the books', () => {
  const USD = {
    ...{ source_currency: 'USD', book_rate: 50, fx_how: 'MULTIPLY' as const, fx_on: '2026-12-20', fx_source: 'Bank' },
    ...{ fx_rounding: 0.01, status: 'POSTED' as const },
    checks: [
      { what: 'TOTAL' as const, account: null, needed: '120520', shown: '120520', fits: true },
      { what: 'ACCOUNT' as const, account: '1310', needed: '100000', shown: '18000', fits: false },
    ],
    fx_differences: [
      {
        ...{ kind: 'PAYMENT' as const, happened_on: '2026-12-28', reference: 'RC-5', source_amount: 2410.4 },
        ...{ rate_books: 50, rate_then: 52, amount: 4820.8 },
      },
    ],
  }
  const RATE: Rate = {
    ...{ id: 4, from_currency: 'USD', to_currency: 'EGP', rate: 50, rate_on: '2026-12-20', source: 'Bank' },
    ...{ status: 'PROPOSED', decided_why: null, mine: false, by: 'Mona', decider: null },
  }
  it('says the rate the way round it was written down', () => {
    expect(rateText(A)).toBe('')
    expect(rateText({ ...A, ...USD })).toBe('1 USD = 50 EGP · 2026-12-20 · Bank')
    expect(rateText({ ...A, ...USD, fx_how: 'DIVIDE', book_rate: 0.02 })).toMatch(/^1 EGP = 0.02 USD/)
  })
  it('shows both amounts, what does not fit in the books, and the exchange difference apart', async () => {
    const p = await open(
      undefined,
      at({ ...USD, books: { entry_no: 'J-1', booked_on: '2026-12-21', currency: 'EGP', total: 120520 } }),
    )
    await p.press('SHOW')
    expect(p.text()).toContain('1 USD = 50 EGP')
    expect(p.text()).toContain('360.00')
    expect(p.text()).toContain('0.01 EGP')
    expect(p.text()).toContain('Account 1310')
    expect(p.text()).toContain('4,820.80')
    await p.press('ANOTHER ENTRY IN THE BOOKS')
    await p.fill('NUMBER OF THE ENTRY IN THE BOOKS', 'J-2')
    await p.fill('NOTE', 'wrong account')
    await p.press('SAVE')
    expect(server.last('rpc.fn_lca_step', 'call')).toMatchObject({ p: { action: 'POSTED', reference: 'J-2' } })
    const parts = reportParts({ ...A, ...USD })
    expect(JSON.stringify(parts)).toContain('Exchange differences, not part of the settlement')
    for (const part of parts) for (const r of part.rows) expect(r).toHaveLength(part.heads.length)
  })
  it('writes a rate down, and another person approves, refuses or takes it back', async () => {
    const p = await open('EXCHANGE RATES')
    expect(p.text()).toContain('No exchange rates yet.')
    await p.press('+ NEW RATE')
    await p.fill('ONE UNIT OF', 'USD')
    await p.fill('IS THIS MUCH', '50')
    await p.fill('WHERE THE RATE COMES FROM', 'Bank')
    server.answers['rpc.fn_lca_home'] = { ...HOME, rates: [RATE] }
    await p.press('SAVE')
    expect(server.last('rpc.fn_fx_rate_save', 'call')).toMatchObject({
      p: { from_currency: 'USD', to_currency: 'EGP', rate: '50', source: 'Bank' },
    })
    await because('REFUSE', 'old rate')
    expect(server.last('rpc.fn_fx_rate_step', 'call')).toEqual({ p_id: 4, p_action: 'REFUSE', p_note: 'old rate' })
    server.answers['rpc.fn_lca_home'] = {
      ...HOME,
      rates: [
        { ...RATE, status: 'APPROVED' },
        { ...RATE, id: 3, status: 'REFUSED', decided_why: 'typed wrong' },
      ],
    }
    await p.press('APPROVE')
    expect(server.last('rpc.fn_fx_rate_step', 'call')).toEqual({ p_id: 4, p_action: 'APPROVE', p_note: '' })
    expect(p.text()).toContain('typed wrong')
    await because('TAKE BACK', 'bank corrected it')
    expect(server.last('rpc.fn_fx_rate_step', 'call')).toMatchObject({ p_action: 'TAKE_BACK' })
  })
})
