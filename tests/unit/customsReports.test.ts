// @vitest-environment jsdom
// CUSTOMS REPORTS: twenty-two reports, each with its columns, its period, its paper and its file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, printed, address } = vi.hoisted(() => ({
  ...{ client: { db: {} as object }, printed: vi.fn(), address: { is: '' } },
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
vi.mock('next/navigation', async real => ({
  ...(await real<object>()),
  useSearchParams: () => new URLSearchParams(address.is),
}))
import { CustomsReports } from '@/features/customsReports'
import { fileOf, GROUPS, paperOf, REPORTS, reportOf, shown } from '@/features/customsReports/lib/reports'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const IMPORTS = [
  ['2026-12-01', 'ICD-1', 'EZN-1', 'HOME_USE', 'EGALY', null, 'RELEASED', 2, 1500.5, 'USD'],
  ['2026-12-02', 'ICD-2', null, 'SOMETHING', null, 'Broker', 'PAID', 1, null, 'USD'],
]
async function open(answer: unknown = { rows: IMPORTS, more: false }, at = '') {
  address.is = at
  server = fakeDb({ 'rpc.fn_customs_report': answer })
  client.db = server.db
  page = await partOf(CustomsReports, {})
}
beforeEach(() => void vi.clearAllMocks())
const asked = () => server.last('rpc.fn_customs_report', 'call') as Record<string, string>

describe('the list', () => {
  it('has the twenty-two reports of the plan, fifteen here and seven on their own page', () => {
    expect(new Set(REPORTS.map(r => r.code)).size).toBe(22)
    expect(REPORTS.filter(r => r.cols)).toHaveLength(15)
    expect(REPORTS.filter(r => r.page)).toHaveLength(7)
    expect(GROUPS.flatMap(g => g.reports)).toHaveLength(22)
    for (const r of REPORTS.filter(x => x.page))
      expect(existsSync(`src/app/(dashboard)${r.page?.split('?')[0]}/page.tsx`)).toBe(true)
  })
  it('gives every amount its currency', () => {
    for (const r of REPORTS.filter(x => x.cols?.some(c => c.kind === 'MONEY')))
      expect(r.cols?.at(-1)?.head).toBe('CURRENCY')
  })
})
describe('a cell', () => {
  const [day, , , regime, , , , lines, value] = reportOf('DAILY_IMPORT')?.cols ?? []
  it('is written by its kind', () => {
    expect(shown('2026-12-01', day)).toBe('2026-12-01')
    expect(shown('HOME_USE', regime)).toContain('FNL')
    expect(shown('SOMETHING', regime)).toBe('SOMETHING')
    expect(shown(1234, lines)).toBe('1,234')
    expect(shown(1234, value)).toBe('1,234.00')
    expect(shown(null, value)).toBeNull()
    expect(shown('', day)).toBeNull()
  })
  it('stays a number on paper, and a code becomes a word', () => {
    const r = reportOf('DAILY_IMPORT')!
    const [part] = paperOf(r, IMPORTS)
    expect(part.heads).toHaveLength(10)
    expect(part.rows[0][8]).toBe(1500.5)
    expect(part.rows[0][6]).toEqual({ say: ['Released'] })
    expect(part.rows[1][2]).toBeNull()
    expect(fileOf(r)).toBe('customs-daily-import')
  })
})
describe('the page', () => {
  afterEach(() => page.leave())
  it('opens a report for this year and prints it', async () => {
    await open()
    expect(page.text()).toContain('Customs cost of a container')
    await page.press('Daily import report')
    expect(asked()).toMatchObject({ p_code: 'DAILY_IMPORT', p_from: expect.stringMatching(/-01-01$/) })
    for (const word of ['ICD-1', '1,500.50', 'Released', 'Broker']) expect(page.text()).toContain(word)
    await page.type('2026-03-01', 'input[type=date]')
    expect(asked().p_from).toBe('2026-03-01')
    await page.press('PDF IN ARABIC')
    expect(printed.mock.calls[0]?.[0]).toMatchObject({ language: 'ar', title: 'Daily import report' })
    await page.press('ALL CUSTOMS REPORTS')
    expect(page.text()).toContain('Use of trade agreements')
  })
  it('opens from an address, without a period where the report says how it is now', async () => {
    await open({ rows: [], more: false }, 'report=SHIPMENT_AGE')
    expect(asked().p_code).toBe('SHIPMENT_AGE')
    expect(page.at.querySelectorAll('input[type=date]')).toHaveLength(0)
    expect(page.text()).toContain('Nothing to report.')
  })
  it('scores each customs broker and says how', async () => {
    const row = ['Nile Brokers', 4, 3, 2.7, 1, 9, 9, 50, 75, 75, 62.5]
    await open({ rows: [row], more: false }, 'report=BROKER_AGE')
    expect(reportOf('BROKER_AGE')?.cols).toHaveLength(row.length)
    for (const word of ['Nile Brokers', 'SCORE, %', '62.5', 'Half for a release within three days'])
      expect(page.text()).toContain(word)
  })
  it('says that lines are left out', async () => {
    await open({ rows: IMPORTS, more: true }, 'report=DAILY_IMPORT')
    expect(page.text()).toContain('Only the first 2,000 lines are shown')
  })
  it('says why there is no answer, and an unknown report shows the list', async () => {
    await open({ error: { message: 'Not for you' } }, 'report=DUTY_HS')
    expect(page.text()).toContain('Not for you')
    await page.leave()
    await open(undefined, 'report=NOTHING')
    expect(page.text()).toContain('Daily export report')
  })
})
