// @vitest-environment jsdom
// CONTROL TOWER: each amount by itself, the ports by what they do, the last days, and the report.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, printed } = vi.hoisted(() => ({ client: { db: {} as object }, printed: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
import { TowerClient } from '@/features/tower'
import { FIGURES, type KeyFigure, unknownOf, valuesOf } from '@/features/tower/lib/figures'
import { AREAS, linesOf, report, type Home } from '@/features/tower/lib/tower'

let page: Awaited<ReturnType<typeof partOf<object>>>
let server: ReturnType<typeof fakeDb>
beforeEach(() => void vi.clearAllMocks())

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
const figure = (kind: string, more: Partial<KeyFigure> = {}): KeyFigure => ({
  ...{ kind, amount: null, currency: null, n: 0, unknown: 0, ...more },
})
const KNOWN: KeyFigure[] = [
  figure('FILES', { n: 12 }),
  figure('CLEARANCE_HOURS', { amount: 31.5, n: 4 }),
  figure('PORT_DAYS'),
  figure('OVERDUE', { n: 3 }),
  figure('OVERDUE', { amount: 700, currency: 'EGP', n: 1 }),
  figure('DUTY_PAID', { amount: 1500, currency: 'EGP', n: 2, unknown: 1 }),
  figure('DUTY_PAID', { amount: 20, currency: 'USD', n: 1 }),
  figure('VARIANCE', { amount: -4.2, n: 6 }),
]
async function open(home: unknown = HOME, figures: unknown = KNOWN) {
  server = fakeDb({ 'rpc.fn_tower_home': home, 'rpc.fn_key_figures': figures })
  client.db = server.db
  page = await partOf(TowerClient, {})
}

describe('a key figure', () => {
  const of = (kind: string) => FIGURES.find(f => f.kind === kind)!
  it('is one of eighteen, and never zero when its data is missing', () => {
    expect(new Set(FIGURES.map(f => f.kind)).size).toBe(18)
    for (const kind of ['PORT_DAYS', 'PENALTIES', 'BROKER']) expect(valuesOf(of(kind), KNOWN)).toEqual([])
    expect(valuesOf(of('FILES'), [figure('FILES')])).toEqual([{ value: '0', unit: '' }])
  })
  it('has its unit, and each currency without a rate its own line', () => {
    expect(valuesOf(of('CLEARANCE_HOURS'), KNOWN)).toEqual([{ value: '31.5', unit: 'hours' }])
    expect(valuesOf(of('VARIANCE'), KNOWN)).toEqual([{ value: '-4.2', unit: '%' }])
    expect(valuesOf(of('DUTY_PAID'), KNOWN).map(v => `${v.value} ${v.unit}`)).toEqual(['1,500.00 EGP', '20.00 USD'])
    expect(valuesOf(of('OVERDUE'), KNOWN).map(v => v.value)).toEqual(['3', '700.00'])
    expect(valuesOf(of('BROKER'), [figure('BROKER', { amount: 62.5, n: 4 })])).toEqual([{ value: '62.5', unit: '%' }])
    expect(unknownOf(of('DUTY_PAID'), KNOWN)).toBe(1)
  })
})
describe('the tab KEY FIGURES', () => {
  afterEach(() => page.leave())
  it('opens first, for a period a person chooses', async () => {
    await open()
    for (const word of ['Active customs files', '12', 'Not available yet', '1 without an amount'])
      expect(page.text()).toContain(word)
    expect(server.last('rpc.fn_key_figures', 'call')).toMatchObject({ p_from: expect.stringMatching(/-01-01$/) })
    await page.type('2026-02-01', 'input[type=date]')
    expect(server.last('rpc.fn_key_figures', 'call')).toMatchObject({ p_from: '2026-02-01' })
  })
  it('says why there is no answer', async () => {
    await open(HOME, { error: { message: 'Not allowed here' } })
    expect(page.text()).toContain('Not allowed here')
  })
})

describe('the control tower', () => {
  afterEach(() => page.leave())

  it('shows every amount by its own kind and currency, and adds none of them', async () => {
    await open()
    await page.press('OPEN AMOUNTS')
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
    expect(cells).toEqual(
      expect.arrayContaining(['ST-1', '-5', 'Escalation', 'DRW-1', '16', 'Attention', '167', 'Advance notification']),
    )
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
