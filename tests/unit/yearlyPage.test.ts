// @vitest-environment jsdom
// YEARLY RECONCILIATION as a person uses it: years and periods, used against accepted, the report and its 33 steps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, saved, printed } = vi.hoisted(() => ({
  client: { db: {} as object },
  saved: vi.fn(),
  printed: vi.fn(),
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ saveBlob: saved }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
import ExcelJS from 'exceljs'
import { YearlyClient } from '@/features/yearly'
import { newYear } from '@/features/yearly/lib/forms'
import { reportParts } from '@/features/yearly/lib/report'
import { workflow } from '@/features/yearly/lib/workflow'
import type { Home, Line, Report, ReportHead, Year } from '@/features/yearly/lib/yearly'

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
const call = (fn: string) => server.last(`rpc.fn_fyr_${fn}`, 'call') as Record<string, unknown>
const cells = () => [...see().at.querySelectorAll('td')].map(td => td.textContent)

const PAST = { starts_on: '2025-01-01', ends_on: '2025-12-31' }
const YEAR: Year = {
  ...{ ...PAST, id: 'y1', code: '2025', close_by: '2026-03-31', responsible: 'u1', person: 'Mona', note: 'first' },
  status: 'OPEN',
  periods: [
    { id: 1, kind: 'MONTH', starts_on: '2025-01-01', ends_on: '2025-01-31', close_by: null, locked_on: null, by: null },
    {
      ...{ id: 2, kind: 'MONTH', starts_on: '2025-02-01', ends_on: '2025-02-28', close_by: '2025-03-10' },
      ...{ locked_on: '2025-03-05', by: 'Omar' },
    },
  ],
  events: [
    { id: 1, what: 'PERIOD_CLOSED', kind: 'MONTH', starts_on: '2025-02-01', note: null, day: '2025-03-05', by: 'Omar' },
    { id: 2, what: 'YEAR_REOPENED', kind: null, starts_on: null, note: 'late lot', day: '2026-01-05', by: null },
  ],
  reports: [],
  settlements: { all: 0, open: 0, authorised: 0, assessed: 0, adjusted: 0, informed: 0 },
  still_open: [],
}
const HEAD: ReportHead = {
  ...{ id: 'r2', version: 2, status: 'CURRENT', note: 'a lot was missing', day: '2026-01-10', mine: false, by: 'Mona' },
  papers: [],
  steps: [
    {
      ...{ id: 1, step: 'INVESTIGATION', done_on: '2026-01-11', reference: 'IN-1', note: null, undone_why: null },
      by: 'Omar',
    },
    {
      ...{ id: 2, step: 'PRODUCTION_REVIEW', done_on: '2026-01-12', reference: null, note: null, by: 'Omar' },
      undone_why: 'too early',
    },
  ],
}
const LINE: Line = {
  ...{ site_code: 'F1', product: 'SHIRT', product_name: 'Shirt', material: 'YARN', material_name: 'Cotton yarn' },
  ...{ stage: 'CUT', lot_no: 'L-1', uom: 'KG', regime: 'TEMP_ADMISSION', treatment: 'DUTY_DUE' },
  ...{ declaration_no: 'ICD-1', line_no: 1, registered_on: '2025-01-10', figures: 'N-1 v1', produced: 1000 },
  ...{ opening: 0, issued: 1300, added: 0, returned: 0, content: 1000, closing: 0, scrap: 150, waste: 100, loss: 50 },
  ...{ by_product: 0, other_out: 0, unexplained: 0, standard: 1100, submitted: 1150, accepted: 1180, actual: 1300 },
  ...{ excess: 120, favourable: 0, duty: 12000, vat: 1680, currency: 'EGP', flags: ['OVER_ACCEPTED'] },
}
const PLAIN: Line = {
  ...{ ...LINE, treatment: 'INFORMATION', regime: 'HOME_USE', declaration_no: null, line_no: null, lot_no: null },
  ...{ accepted: null, excess: null, duty: null, vat: null, currency: null, flags: ['NO_ACCEPTANCE'] },
  ...{ stage: null, uom: null, site_code: null, actual: 0, content: null },
}
const REPORT: Report = {
  ...{ id: 'r2', version: 2, day: '2026-01-10' },
  head: {
    ...{ ...PAST, name_en: 'Delta Textiles', name_ar: 'دلتا للمنسوجات', tax_id: '100-200-300', code: '2025' },
    licences: [{ kind: 'REGISTER', licence_no: 'IR-7', site_code: null, valid_from: null, valid_to: null }],
  },
  lines: [LINE, PLAIN],
  lots: [
    {
      ...{ item_code: 'YARN', lot_no: 'L-1', regime: 'TEMP_ADMISSION', declaration_no: 'ICD-1', line_no: 1 },
      ...{ registered_on: '2025-01-10', hs_code: '520512', origin: 'IN', pof: 'Cairo', pod: 'Alexandria', uom: 'KG' },
      ...{ received: 5000, exported: 1000, released: 0, balance: 2700 },
    },
  ],
  approvals: [
    {
      ...{ norm_no: 'N-1', version: 1, item_code: 'SHIRT', document_no: 'ICA-1', document_on: '2024-12-01' },
      ...{ valid_from: '2025-01-01', valid_to: null },
    },
  ],
  settlements: [],
  papers: [],
}
const home = (y: Partial<Year> = {}): Home => ({
  ...{ organization: 'o1', people: [{ id: 'u1', name: 'Mona' }] },
  years: [{ ...YEAR, ...y }],
})

async function open(tab?: string, h: object = home(), given: object = {}) {
  server = fakeDb({ 'rpc.fn_fyr_home': h, 'rpc.fn_fyr_rows': [LINE], 'rpc.fn_fyr_report': REPORT, ...given })
  client.db = server.db
  page = await partOf(YearlyClient, {})
  if (tab) await page.press(tab)
  return page
}
/** Presses a button that asks for a reason first */
const because = async (label: string, reason: string) => {
  await see().press(label)
  await see().type(reason, '[aria-label="Reason"]')
  await see().press(label)
}

describe('yearly reconciliation', () => {
  it('says why nothing can be shown, and what is still empty', async () => {
    const p = await open(undefined, NO)
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_fyr_home'] = { ...home(), years: [] }
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('No fiscal years yet.')
    await p.press('YEARLY REPORT')
    expect(p.text()).toContain('No fiscal years yet.')
  })

  it('makes a fiscal year of any days, and proposes the one after the newest', async () => {
    expect(newYear([], '2026-05-01')).toEqual({ code: '2026', starts_on: '2026-01-01', ends_on: '2026-12-31' })
    const july = { ...YEAR, starts_on: '2025-07-01', ends_on: '2026-06-30' }
    expect(newYear([july])).toMatchObject({ starts_on: '2026-07-01', ends_on: '2027-06-30' })
    const p = await open()
    await p.press('+ NEW FISCAL YEAR')
    await p.fill('FIRST DAY', '2026-07-01')
    server.answers['rpc.fn_fyr_save'] = NO
    await p.press('SAVE')
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_fyr_save'] = 'y2'
    await p.press('SAVE')
    expect(call('save').p).toMatchObject({ code: '2026', starts_on: '2026-07-01', ends_on: '2026-12-31' })
    await p.press('CHANGE')
    await p.fill('NOTE', 'second')
    await p.press('SAVE')
    expect(call('save').p).toMatchObject({ id: 'y1', responsible: 'u1', note: 'second' })
  })

  it('closes a period, reopens it only with a reason, and adds one of its own', async () => {
    const p = await open()
    await p.press('CLOSE')
    expect(call('period_lock')).toEqual({ p_id: 1, p_lock: true, p_note: '' })
    await because('REOPEN', 'a lot came late')
    expect(call('period_lock')).toEqual({ p_id: 2, p_lock: false, p_note: 'a lot came late' })
    expect(cells()).toContain('late lot')
    await p.press('CLOSE BY')
    expect(() => p.box('KIND OF PERIOD')).toThrow()
    await p.fill('CLOSE BY', '2025-02-15')
    await p.press('SAVE')
    expect(call('period_save').p).toMatchObject({ id: '1', close_by: '2025-02-15' })
    await p.press('+ NEW PERIOD')
    await p.fill('KIND OF PERIOD', 'ADJUSTMENT')
    await p.fill('REASON', 'audit')
    await p.press('SAVE')
    expect(call('period_save').p).toMatchObject({ year_id: 'y1', kind: 'ADJUSTMENT', note: 'audit' })
  })

  it('compares what was used with what is accepted for any days', async () => {
    const p = await open('RECONCILIATION SO FAR')
    expect(cells()).toEqual(expect.arrayContaining(['1,300', '1,180', '120', '12,000.00', 'Duty is due']))
    server.answers['rpc.fn_fyr_rows'] = []
    await p.fill('FROM', '2025-02-01')
    expect(call('rows')).toMatchObject({ p_from: '2025-02-01' })
    expect(p.text()).toContain('No production in these days.')
    server.answers['rpc.fn_fyr_rows'] = NO
    await p.fill('TO', '2025-03-01')
    expect(p.text()).toContain('Not allowed')
  })

  it('prepares the first report, and a new version only with its reason', async () => {
    const p = await open('YEARLY REPORT')
    expect(p.text()).toContain('No report was prepared for this year yet.')
    server.answers['rpc.fn_fyr_home'] = home({
      reports: [HEAD, { ...HEAD, id: 'r1', version: 1, status: 'REPLACED', note: null, steps: [] }],
    })
    await p.press('PREPARE THE REPORT')
    expect(call('report_ask')).toEqual({ p: { year: 'y1', note: '' } })
    expect(p.text()).toContain('a lot was missing')
    await p.press('PREPARE A NEW VERSION')
    await p.fill('WHY A NEW VERSION IS NEEDED', 'a wrong lot')
    server.answers['rpc.fn_fyr_report_ask'] = { job: 'j1' } // a year with many production orders
    await p.press('SAVE')
    expect(call('report_ask')).toEqual({ p: { year: 'y1', note: 'a wrong lot' } })
    expect(p.text()).toContain('The report is made in the background.')
    server.answers['rpc.fn_fyr_report'] = NO
    await p.press('v1 · 2026-01-10')
    expect(call('report')).toEqual({ p_id: 'r1' })
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_fyr_report'] = { ...REPORT, lines: [] }
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('No production in these days.')
  })

  it('tells what keeps the year open, steps in words', async () => {
    const still_open = [
      { code: 'STEPS', n: 2, what: 'INVESTIGATION, PRODUCTION_REVIEW' },
      { code: 'DIFFERENCES', n: 1, what: 'EX-1' },
      { code: 'NO_REPORT', n: 1, what: null },
    ]
    const p = await open('YEARLY REPORT', home({ still_open }))
    expect(p.text()).toContain('WHAT KEEPS THE YEAR OPEN')
    expect(p.text()).toContain('Differences without an answer1EX-1')
    expect(p.text()).not.toContain('PRODUCTION_REVIEW')
  })

  it('writes steps down and takes them back, and closes and reopens the year', async () => {
    const p = await open('YEARLY REPORT', home({ reports: [HEAD] }))
    await p.press('WRITE DOWN')
    await p.fill('NUMBER OF THE PAPER', 'PR-1')
    await p.press('SAVE')
    expect(call('step').p).toMatchObject({ report_id: 'r2', step: 'PRODUCTION_REVIEW', reference: 'PR-1' })
    await because('UNDO', 'too early')
    expect(call('step').p).toEqual({ report_id: 'r2', step: 'INVESTIGATION', note: 'too early', undo: true })
    server.answers['rpc.fn_fyr_home'] = home({ reports: [HEAD], status: 'CLOSED' })
    await p.press('CLOSE THE YEAR')
    expect(call('close')).toEqual({ p_year: 'y1', p_close: true, p_note: '' })
    expect(p.button('WRITE DOWN')).toBeUndefined()
    await because('REOPEN THE YEAR', 'customs asked')
    expect(call('close')).toEqual({ p_year: 'y1', p_close: false, p_note: 'customs asked' })
  })

  it('knows 33 steps, each from where it happened', () => {
    const done = (y: Partial<Year>, today = '2026-02-01') =>
      workflow({ ...YEAR, ...y }, today)
        .filter(s => s.done !== 'NO')
        .map(s => `${s.nr}${s.done === 'YES' ? '' : '?'}`)
    expect(workflow(YEAR, '2025-01-01')).toHaveLength(33)
    expect(done({ periods: [] }, '2025-01-01')).toEqual(['1'])
    expect(done({})).toEqual(['1', '2', '3?', '6'])
    // a step that was taken back does not count
    expect(done({ reports: [HEAD] })).toEqual(['1', '2', '3?', '4', '5', '6', '7'])
    const settlements = { all: 2, open: 1, authorised: 2, assessed: 2, adjusted: 1, informed: 0 }
    expect(done({ status: 'CLOSED', settlements })).toEqual([
      ...['1', '2', '3?', '6', '20', '21', '22', '23', '24', '25?', '27?', '28?', '33'],
    ])
  })

  it('has every part of the report that says something, with numbers as numbers', () => {
    const parts = reportParts(REPORT, { ...YEAR, reports: [HEAD] })
    for (const p of parts) for (const r of p.rows) expect(r).toHaveLength(p.heads.length)
    expect(parts.map(p => p.title)).toEqual([
      'Organization and year',
      'Approvals of the Industrial Control Authority',
      'Consumption against the accepted figures',
      'Balance of the material',
      'Duty on what is too much, line by line of the import declarations',
      'Lots under a customs regime',
      'Reviews and papers',
    ])
    expect(parts[2]?.rows[0]?.slice(8, 16)).toEqual([1000, 1100, 1150, 1180, 1300, 120, 200, 120])
    expect(parts[3]?.rows[0]?.slice(-2)).toEqual([76.9231, 23.0769])
    expect(parts[3]?.rows[1]?.slice(-2)).toEqual([null, null])
    expect(parts[4]?.rows).toHaveLength(1)
  })

  it('gives the report as PDF and as Excel in Arabic and English', async () => {
    const p = await open('YEARLY REPORT', home({ reports: [HEAD] }))
    await p.press('PDF IN ARABIC')
    await p.press('PDF IN ENGLISH')
    expect(printed.mock.calls.map(c => (c[0] as { language: string }).language)).toEqual(['ar', 'en'])
    await p.press('EXCEL IN ARABIC')
    await p.press('EXCEL IN ENGLISH')
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(2))
    const names = saved.mock.calls.map(c => c[1] as string).sort()
    expect(names).toEqual(['customs-2025-v2-ar.xlsx', 'customs-2025-v2-en.xlsx'])
    const arabic = saved.mock.calls.find(c => c[1] === names[0])?.[0] as Blob
    const book = new ExcelJS.Workbook()
    const bytes = await new Promise<ArrayBuffer>(done => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result as ArrayBuffer)
      reader.readAsArrayBuffer(arabic)
    })
    await book.xlsx.load(bytes)
    const sheet = book.worksheets[2]
    expect(sheet?.views[0]?.rightToLeft).toBe(true)
    expect(sheet?.getRow(1).getCell(1).value).toContain('التقرير السنوي لفروق معدلات الاستخدام')
    expect(sheet?.getRow(4).getCell(13).value).toBe(1300)
    // words of the app are said in the language of the report; what a person typed stays as it is
    expect(sheet?.getRow(4).getCell(18).value).toBe('أكثر من المقبول')
    expect(sheet?.getRow(4).getCell(2).value).toBe('SHIRT · Shirt')
  })
})
