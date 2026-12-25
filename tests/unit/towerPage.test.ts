// @vitest-environment jsdom
// CONTROL TOWER: each amount by itself, the ports by what they do, the last days, and the report.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, printed } = vi.hoisted(() => ({ client: { db: {} as object }, printed: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
import { TowerClient } from '@/features/tower'
import { AREAS, linesOf, report, type Home } from '@/features/tower/lib/tower'

let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => void vi.clearAllMocks())
afterEach(() => page.leave())

const port = { direction: 'IMPORT' as const, declarations: 4, dwell: 0, dwell_days: null, fees: null }
const HOME: Home = {
  as_of: '2026-12-25T08:00:00Z',
  on: { EDF: true },
  money: [
    { area: 'OBLIGATIONS', kind: 'SUSPENDED_DUTY', currency: 'EGP', amount: 5000, unknown: 2 },
    { area: 'OBLIGATIONS', kind: 'SUSPENDED_DUTY', currency: 'USD', amount: 100, unknown: 0 },
    { area: 'SUPPORT', kind: 'EDF_RECOGNISED', currency: 'EGP', amount: 6000, unknown: 0 },
    { area: 'SUPPORT', kind: 'EDF_RECEIVED', currency: 'EGP', amount: 2500, unknown: 0 },
  ],
  counts: [{ area: 'SETTLEMENTS', kind: 'OPEN_SETTLEMENTS', n: 3, late: 1 }],
  ports: [
    { ...port, role: 'POF', code: 'EGCAI', name: 'Cairo', cleared: 3, clearing_days: 4.5, fees: { EGP: 700 } },
    {
      ...port,
      role: 'POD',
      code: 'EGALY',
      name: 'Alexandria',
      cleared: 0,
      clearing_days: null,
      dwell: 2,
      dwell_days: 6,
    },
    { ...port, role: 'POL', direction: 'EXPORT', code: 'EGSOK', name: null, cleared: 1, clearing_days: 1 },
  ],
  missing: [
    { kind: 'NO_IDA', what: 'ICD-7 / 1', item_code: 'YARN', day: '2026-12-01', qty: 100, uom: 'KG' },
    { kind: 'NO_ICA', what: 'MO-9', item_code: 'SHIRT', day: '2026-11-20', qty: 40, uom: null },
  ],
  days: [
    { kind: 'SETTLEMENT', what: 'ST-1', due: '2026-12-20', days_left: -5 },
    { kind: 'CLAIM', what: 'DRW-1', due: '2027-01-10', days_left: 16 },
    { kind: 'ORIGIN', what: 'EUR-1', due: '2027-06-10', days_left: 167 },
  ],
}
async function open(home: unknown = HOME) {
  client.db = fakeDb({ 'rpc.fn_tower_home': home }).db
  page = await partOf(TowerClient, {})
}

describe('the control tower', () => {
  it('shows every amount by its own kind and currency, and adds none of them', async () => {
    await open()
    const text = page.text()
    for (const word of ['5,000.00 EGP', '100.00 USD', '2 without an amount', '6,000.00 EGP', '2,500.00 EGP', '1 late'])
      expect(text).toContain(word)
    for (const sum of ['5,100', '8,500', '13,500']) expect(text).not.toContain(sum)
    // an area without figures, because its module is off, is not shown
    expect(text).not.toContain('TRADE QUALIFICATION')
    const links = [...page.at.querySelectorAll('a')].map(a => a.getAttribute('href'))
    expect(links).toEqual(['/customs/obligations', '/customs/settlements', '/customs/claims'])
  })

  it('judges each port by what it does', async () => {
    await open()
    await page.press('PORTS')
    const text = page.text()
    expect(text.indexOf('PORTS OF FILING')).toBeLessThan(text.indexOf('PORTS OF LOADING'))
    for (const word of ['4.5', 'from 3 records', '700.00 EGP', 'from 2 records', 'EGSOK']) expect(text).toContain(word)
  })

  it('lists the last days with those that are over', async () => {
    await open()
    await page.press('LAST DAYS')
    const cells = [...page.at.querySelectorAll('td')].map(td => td.textContent)
    expect(cells).toEqual(expect.arrayContaining(['ST-1', '-5', 'DRW-1', '16', '167']))
  })

  it('names what stands without the approval of one of the two authorities', async () => {
    await open()
    await page.press('WITHOUT APPROVAL')
    const text = page.text()
    for (const word of ['ICD-7 / 1', 'YARN', '100 KG', 'MO-9', 'SHIRT']) expect(text).toContain(word)
    expect(text).toContain('Import without an import approval (IDA)')
    expect(text).toContain('Production without accepted consumption (ICA)')
  })

  it('prints what the page shows', async () => {
    await open()
    await page.press('PDF IN ARABIC')
    expect(printed.mock.calls[0]?.[0]).toMatchObject({ language: 'ar' })
    const titles = report(HOME).map(p => p.title)
    expect(titles).toEqual([
      ...['CUSTOMS OBLIGATIONS', 'CUSTOMS SETTLEMENTS', 'EXPORT SUPPORT'],
      ...['PORTS OF FILING', 'PORTS OF LOADING', 'PORTS OF DISCHARGE'],
      ...['WITHOUT APPROVAL', 'LAST DAYS'],
    ])
    const all = AREAS.flatMap(a => a.kinds.map(k => `${a.area} ${k.kind}`))
    expect(new Set(all).size).toBe(all.length)
    expect(AREAS.flatMap(a => linesOf(HOME, a))).toHaveLength(5)
  })

  it('says when there is nothing, or no answer', async () => {
    await open({ ...HOME, money: [], counts: [], ports: [], missing: [], days: [] })
    await page.press('WITHOUT APPROVAL')
    expect(page.text()).toContain('has its approval.')
    await page.press('PORTS')
    expect(page.text()).toContain('No declaration names its ports yet.')
    await page.press('LAST DAYS')
    expect(page.text()).toContain('No last days recorded.')
    await page.leave()
    await open({ error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
  })
})
