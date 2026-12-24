// @vitest-environment jsdom
// The report on landed cost: no figure while a part of it is not known, and what somebody has to look at.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { CostReports } from '@/features/landed/components/CostReports'
import { groups, open, reportFile, type ReportLot } from '@/features/landed/lib/report'

const lot = (part: Partial<ReportLot> = {}): ReportLot => ({
  ...{ consignment: 'BL-1', item_code: 'YARN', lot_no: 'L1', received_on: '2026-12-01', origin: 'CN' },
  ...{ destination: 'EGALY', shipment: null, incoterm: 'FOB', supplier: 'Mill', kg: 100, m3: 2, boxes: 1, teu: 2 },
  ...{ goods: 1000, total: 1100, duty: 0, duty_state: 'SUSPENDED', cost: 100, budget: null, estimate: 100 },
  ...{ actual: null, accrued: null, kinds: 1, ...part },
})

describe('landed cost by supplier, origin and so on', () => {
  it('adds the lots up and works out the price per kg, cubic metre, container and TEU', () => {
    const { rows, all } = groups([lot(), lot({ lot_no: 'L2', cost: 300, supplier: 'Dyer' })], 'supplier')
    expect(rows.map(r => r.name)).toEqual(['Dyer', 'Mill'])
    expect(rows[1]).toMatchObject({ perKg: 1, perM3: 50, perBox: 100, perTeu: 50, share: 10 })
    expect(all).toMatchObject({ lots: 2, cost: 400, goods: 2000, total: 2200 })
  })
  it('gives no price per kg while the weight of one lot is not known', () => {
    const { all } = groups([lot(), lot({ kg: null })], 'origin')
    expect(all).toMatchObject({ kg: null, perKg: null, perM3: 50 })
    expect(groups([lot({ kg: 0, goods: 0 })], 'origin').all).toMatchObject({ perKg: null, share: null })
  })
  it('compares only the lots that have a budget with that budget', () => {
    const { all } = groups([lot({ budget: 80 }), lot({ cost: 900 })], 'origin')
    expect(all).toMatchObject({ budget: 80, over: 20 })
    expect(groups([lot()], 'origin').all.over).toBeNull()
  })
  it('names what is owed, what has no cost yet and what is above its budget', () => {
    const list = open([
      lot({ consignment: 'FINE', budget: 100 }),
      lot({ consignment: 'OWED', accrued: 40 }),
      lot({ consignment: 'EMPTY', cost: 0, kinds: 0 }),
      lot({ consignment: 'OVER', budget: 60 }),
    ])
    expect(list.map(o => o.consignment).sort()).toEqual(['EMPTY', 'OVER', 'OWED'])
    expect(list.find(o => o.consignment === 'OVER')?.over).toBe(40)
    expect(list.find(o => o.consignment === 'EMPTY')?.none).toBe(true)
  })
  it('writes one line for each lot into the file', () => {
    const [row] = reportFile({ from: '', to: '', currency: 'EGP', lots: [lot()] })
    expect(row).toMatchObject({ CONSIGNMENT: 'BL-1', TEU: 2, CURRENCY: 'EGP', 'LOGISTICS COST': 100 })
  })
})

describe('the page of the report', () => {
  afterEach(() => (document.body.innerHTML = ''))
  it('shows the answer, and takes it away when a day changes', async () => {
    const report = { from: '2026-01-01', to: '2026-12-24', currency: 'EGP', lots: [lot({ kinds: 0, supplier: null })] }
    client.db = fakeDb({ 'rpc.fn_lcm_report': report }).db
    const page = await partOf(CostReports, { flash: vi.fn() })
    await page.press('SHOW')
    expect(page.text()).toContain('Not known')
    expect(page.text()).toContain('No costs yet')
    await page.fill('GROUP BY', 'incoterm')
    expect(page.text()).toContain('FOB')
    await page.fill('FROM', '2026-02-01')
    expect(page.text()).not.toContain('FOB')
    await page.leave()
  })
  it('says why there is no answer', async () => {
    const flash = vi.fn()
    client.db = fakeDb({ 'rpc.fn_lcm_report': { error: { message: 'Choose the first and the last day' } } }).db
    const page = await partOf(CostReports, { flash })
    await page.press('SHOW')
    expect(flash).toHaveBeenCalledWith('Choose the first and the last day', false)
    await page.leave()
  })
})
