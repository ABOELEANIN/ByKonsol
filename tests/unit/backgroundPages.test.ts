// @vitest-environment jsdom
// BACKGROUND WORK, ORDER LINES and CUSTOMS OFFICES as a person uses them, in front of a stand-in for the database.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, saved, csv } = vi.hoisted(() => ({ client: { db: {} as object }, saved: vi.fn(), csv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ saveBlob: saved, downloadCsv: csv }))
import ExcelJS from 'exceljs'
import { JobsClient } from '@/features/jobs/components/JobsClient'
import { progress, type YearJob } from '@/features/jobs/lib/jobs'
import { OfficesClient } from '@/features/offices/components/OfficesClient'
import { missing, type OfficeList } from '@/features/offices/lib/offices'
import { OrderLines } from '@/features/reports/components/OrderLines'
import { asked, NO_FILTER, type OrderLine } from '@/features/reports/lib/lines'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>> | undefined
beforeEach(() => void vi.clearAllMocks())
afterEach(async () => {
  await page?.leave()
  page = undefined
  vi.useRealTimers()
})
const NO = { error: { message: 'Not allowed' } }
const call = (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }).p
async function open(part: () => React.ReactNode, given: object) {
  server = fakeDb({ ...given })
  client.db = server.db
  page = await partOf(part as React.FunctionComponent<object>, {})
  return page
}
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

const JOB: YearJob = {
  ...{ id: 'j1', year: '2025', status: 'RUNNING', step: 'READ', orders: 900, lines: null, tries: 1, restarts: 0 },
  ...{ error: null, by: 'Mona', asked_at: '2026-01-02T10:00:00Z', started_at: null, beat_at: '2026-01-02T10:00:00Z' },
  ...{ ended_at: null, next_try_at: null, stale: false },
}
const jobs = (reports: YearJob[], year = true, more: object = {}) => ({
  ...{ may: { year }, reports, costs: [], notices: [], messages: [] },
  ...more,
})

describe('background work', () => {
  it('says how far a report is', () => {
    expect(progress({ ...JOB, status: 'WAITING' })).toContain('within a minute')
    expect(progress(JOB)).toContain('Step 1 of 2')
    expect(progress({ ...JOB, step: 'WRITE' })).toContain('Step 2 of 2')
    expect(progress({ ...JOB, next_try_at: 'soon' })).toContain('tried again')
    expect(progress({ ...JOB, status: 'DONE' })).toBe('')
  })

  it('is read again by itself only while a report is in work', async () => {
    vi.useFakeTimers()
    const p = await open(JobsClient, { 'rpc.fn_jobs_home': jobs([JOB]) })
    const reads = () => server.calls.filter(c => c.on === 'rpc.fn_jobs_home').length
    await pass(0)
    expect(reads()).toBe(1)
    server.answers['rpc.fn_jobs_home'] = jobs([{ ...JOB, status: 'DONE', lines: 40, ended_at: JOB.asked_at }])
    await pass(10_000)
    expect(p.text()).toContain('Done')
    await pass(60_000)
    expect(reads()).toBe(2)
  })

  it('a report is stopped, one that failed is done again, and why it failed is shown', async () => {
    const p = await open(JobsClient, { 'rpc.fn_jobs_home': jobs([{ ...JOB, stale: true, restarts: 2 }]) })
    expect(p.text()).toContain('Nothing has happened for more than 10 minutes')
    expect(p.text()).toContain('Begun again because a record changed: 2')
    server.answers['rpc.fn_job_step'] = NO
    await p.press('STOP')
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_job_step'] = null
    server.answers['rpc.fn_jobs_home'] = jobs([{ ...JOB, status: 'FAILED', error: 'No rate for 2025-03-01' }])
    await p.press('STOP')
    expect(call('fn_job_step')).toEqual({ id: 'j1', action: 'STOP' })
    expect(p.text()).toContain('No rate for 2025-03-01')
    await p.press('DO IT AGAIN')
    expect(call('fn_job_step')).toEqual({ id: 'j1', action: 'AGAIN' })
  })

  it('who may not make the report has no buttons, and what else waits is listed with its page', async () => {
    const waits = {
      costs: [
        {
          ...{ id: 'c1', settlement_no: 'ST-1', status: 'FAILED', tries: 3, error: 'No weight', stale: true },
          ...{ created_at: JOB.asked_at, updated_at: JOB.asked_at },
        },
      ],
      notices: [{ id: 'n1', adjustment_no: null, kind: 'POST', tries: 1, error: null, sent_at: null }],
      messages: [
        {
          ...{ id: 'm1', source: 'SAP', message_id: 'X9', kind: 'PO', order_no: null, revision: null, tries: 1 },
          ...{ reason: 'older revision', error: null, received_at: JOB.asked_at },
        },
      ],
    }
    const p = await open(JobsClient, { 'rpc.fn_jobs_home': jobs([JOB], false, waits) })
    expect(p.button('STOP')).toBeUndefined()
    for (const said of ['ST-1', 'No weight', 'more than a day', 'SAP · X9', 'older revision'])
      expect(p.text()).toContain(said)
    expect([...p.at.querySelectorAll('td a')].map(a => a.getAttribute('href'))).toEqual([
      ...['/customs/cost-adjustments', '/customs/cost-adjustments', '/orders/purchase?tab=connections'],
    ])
  })

  it('says why nothing can be shown, and when nothing waits', async () => {
    const p = await open(JobsClient, { 'rpc.fn_jobs_home': NO })
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_jobs_home'] = jobs([])
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('Nothing waits and nothing failed.')
  })
})

const LINE: OrderLine = {
  ...{ id: 'l1', kind: 'PO', order_id: 'o1', order_no: 'PO-1', line_no: 10, item_code: 'YARN', description: 'Yarn' },
  ...{ uom: 'KG', ordered: 100, approved: 100, allocated: 80, version: 2, revision: 'B', version_status: 'CURRENT' },
  ...{ approved_on: '2026-01-05T08:00:00Z', older: true, shipment_id: 's1', shipment: 'SH-1', status: 'BOOKED' },
  ...{ day: '2026-01-06', quantity: 80, gone: 0, held: 30, why: 'QUALITY', declared: 50, filed: 0 },
  declarations: [{ id: 'd1', no: 'ICD-1', line: 1, status: 'DRAFT', quantity: 50, filed: 0, version: 1 }],
  ...{ currency: 'USD', worth: 160 },
}
const lines = (all = 1, rows = [LINE]) => ({
  ...{ all, held: 1, not_declared: 0, rows },
  held_worth: [
    { kind: 'PO', currency: 'USD', amount: 60 },
    { kind: 'SO', currency: 'EUR', amount: 5 },
  ],
})

describe('order lines', () => {
  it('asks only for the filters that are set, from the first page on', async () => {
    expect(asked({ ...NO_FILTER, q: 'a', kind: ' ' }, 0, 10)).toEqual({ q: 'a', start: 0, size: 10 })
    vi.useFakeTimers()
    const p = await open(OrderLines, { 'rpc.fn_lines_report': lines(250) })
    await pass(250)
    expect(p.text()).toContain('1–1 / 250')
    await p.press('NEXT')
    await pass(250)
    expect(call('fn_lines_report')).toEqual({ start: 100, size: 100 })
    await p.fill('DECLARATION', 'ICD')
    await pass(250)
    expect(call('fn_lines_report')).toEqual({ declaration: 'ICD', start: 0, size: 100 })
  })

  it('shows the version, the declarations and what is held, and gives a file of all of it', async () => {
    vi.useFakeTimers()
    const p = await open(OrderLines, { 'rpc.fn_lines_report': lines() })
    await pass(250)
    for (const said of [
      'v2 · B · 2026-01-05',
      'older version',
      'ICD-1 / 1 · 50',
      '160.00 USD',
      '60.00 USD',
      '5.00 EUR',
    ])
      expect(p.text()).toContain(said)
    server.answers['rpc.fn_lines_report'] = lines(6000)
    await p.press('DOWNLOAD')
    expect(call('fn_lines_report')).toEqual({ start: 0, size: 5000 })
    expect(csv.mock.calls[0]?.[1]).toMatchObject([{ ORDER: 'PO-1', HELD: 30, DECLARATIONS: 'ICD-1 / 1: 50' }])
    expect(p.text()).toContain('The file holds the first 5000 lines.')
    server.answers['rpc.fn_lines_report'] = NO
    await p.press('DOWNLOAD')
    expect(p.text()).toContain('Not allowed')
  })

  it('says when an order has no approved version, and when nothing fits', async () => {
    vi.useFakeTimers()
    const bare = { ...LINE, version: null, older: false, declarations: [], why: null, worth: null }
    const p = await open(OrderLines, { 'rpc.fn_lines_report': lines(1, [bare]) })
    await pass(250)
    expect(p.text()).toContain('No approved version')
    server.answers['rpc.fn_lines_report'] = lines(0, [])
    await p.fill('SHIPMENT', 'x')
    await pass(250)
    expect(p.text()).toContain('No line fits these filters.')
  })
})

const LIST: OfficeList = {
  ...{ id: 'f1', country: 'EG', version: 1, authority: 'Customs', title: 'List 7', url: null, paper_ref: '7/2026' },
  ...{ published_on: '2026-02-01', file_name: 'a.xlsx', note: null, status: 'PROPOSED', decided_why: null },
  ...{ mine: false, by: 'Mona', decider: null, states: { NEW: 1, UNKNOWN_PLACE: 1 } },
}
const NOTHING = { import_filing: null, export_filing: null, loading: null, discharge: null }
const offices = (more: Partial<OfficeList> = {}, rest: object = {}) => ({
  ...{ country: 'EG', decides: true, lists: [{ ...LIST, ...more }] },
  countries: [
    { code: 'EG', name: 'Egypt' },
    { code: 'TR', name: 'Turkey' },
  ],
  rows: [
    {
      ...{ ...NOTHING, nr: 1, place_code: 'EGDAM', name: 'Damietta', known_as: null, office_code: '12' },
      ...{ office_type: null, import_filing: true, loading: false, state: 'NEW' },
    },
  ],
  gaps: { ...{ places: 9, import_filing: 4, export_filing: 4, loading: 4, discharge: 4 }, rows: [] },
  ...rest,
})

describe('customs offices', () => {
  it('a list says its source, its rows can be opened, and another person decides', async () => {
    const p = await open(OfficesClient, { 'rpc.fn_office_lists': offices() })
    expect(p.text()).toContain('Customs · 7/2026 · a.xlsx')
    await p.press('ROWS')
    expect(call('fn_office_lists')).toEqual({ country: 'EG', list: 'f1' })
    expect(p.text()).toContain('Nobody has said')
    await p.press('APPROVE')
    expect(call('fn_office_list_step')).toEqual({ id: 'f1', action: 'APPROVE', note: '' })
    await p.press('REFUSE')
    await p.type('an old list', '[aria-label="Reason"]')
    await p.press('REFUSE')
    expect(call('fn_office_list_step')).toEqual({ id: 'f1', action: 'REFUSE', note: 'an old list' })
    server.answers['rpc.fn_office_lists'] = offices({ mine: true })
    await p.fill('COUNTRY', 'TR')
    expect(call('fn_office_lists')).toEqual({ country: 'TR' })
    expect(p.button('APPROVE')).toBeUndefined()
    expect(p.text()).toContain('Another person has to approve this')
  })

  it('what nobody has said is counted, and a place outside the list that counts is named', async () => {
    const gap = { ...NOTHING, code: 'EGALY', name: 'Alexandria', used: 6, not_in_list: true }
    const gaps = { ...offices().gaps, rows: [gap] }
    const p = await open(OfficesClient, { 'rpc.fn_office_lists': offices({ status: 'APPROVED', url: 'https://x.eg' }) })
    expect(p.button('TAKE BACK')).toBeDefined()
    await p.press('WHAT NOBODY HAS SAID YET')
    expect(p.text()).toContain('Everything is said about every place')
    server.answers['rpc.fn_office_lists'] = offices({}, { gaps })
    await p.fill('COUNTRY', 'TR')
    expect(p.text()).toContain('EGALY · Alexandria')
    expect(p.text()).toContain('Not in the list that counts')
  })

  it('the Portal Super Admin adds and removes a port of the new export system, others read them', async () => {
    const ports = [{ code: 'EGAIS', name: 'Ain Sokhna', since: '2026-07-18' }]
    const given = { 'rpc.fn_office_lists': offices(), 'rpc.fn_export_ports': { super: false, ports } }
    const p = await open(OfficesClient, given)
    await p.press('NEW EXPORT SYSTEM')
    expect(p.text()).toContain('EGAIS · Ain Sokhna')
    expect(p.button('REMOVE')).toBeUndefined()
    await p.press('PUBLISHED LISTS')
    server.answers['rpc.fn_export_ports'] = { super: true, ports }
    await p.press('NEW EXPORT SYSTEM')
    expect(p.button('ADD PORT')?.disabled).toBe(true)
    server.answers['rpc.fn_export_ports'] = { super: true, ports: [] }
    await p.press('REMOVE')
    expect(server.last('rpc.fn_export_port_save', 'call')).toEqual({ p_port: 'EGAIS', p_since: null })
    expect(p.text()).toContain('No port yet.')
  })

  it('a list is brought in with its source and a filled form, never without them', async () => {
    expect(missing({})).toContain('who published')
    expect(missing({ authority: 'a', title: 'b' })).toContain('the day')
    expect(missing({ authority: 'a', title: 'b', published_on: '2026-02-01' })).toContain('where the list can be read')
    const p = await open(OfficesClient, { 'rpc.fn_office_lists': offices({}, { lists: [] }) })
    await p.press('+ BRING A LIST IN')
    await p.fill('PUBLISHED BY', 'Customs')
    await p.fill('TITLE OF THE LIST', 'List 8')
    await p.fill('PUBLISHED ON', '2026-03-01')
    await p.fill('NUMBER OF THE LETTER', '8/2026')
    expect(p.text()).toContain('Choose the filled form')

    await p.press('DOWNLOAD FORM')
    await vi.waitFor(() => expect(saved).toHaveBeenCalled())
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (saved.mock.calls[0]?.[0] as Blob).arrayBuffer())
    const put = async (row: string[], name = 'filled.xlsx') => {
      row.forEach((v, i) => void (wb.worksheets[0].getCell(2, i + 1).value = v))
      const box = p.at.ownerDocument.querySelector<HTMLInputElement>('input[type=file]')
      if (!box) throw new Error('No file box')
      const file = name.endsWith('.xlsx') ? new File([await wb.xlsx.writeBuffer()], name) : new File(['x'], name)
      Object.defineProperty(box, 'files', { value: [file], configurable: true })
      await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
      await vi.waitFor(() => expect(p.text()).toContain(name))
    }
    await put(['EGDAM', 'Damietta', '', '', 'maybe'], 'wrong.xlsx')
    expect(p.text()).toContain('does not fit')
    await put(['EGDAM', 'Damietta', '12', '', 'yes', 'no', '', ''])
    await p.press('SAVE')
    expect(call('fn_office_list_save')).toEqual({
      ...{ authority: 'Customs', title: 'List 8', published_on: '2026-03-01', paper_ref: '8/2026', country: 'EG' },
      file_name: 'filled.xlsx',
      rows: [{ place_code: 'EGDAM', name: 'Damietta', office_code: '12', import_filing: true, export_filing: false }],
    })
    expect(p.text()).toContain('It waits for the approval of a portal admin')
  })
})
