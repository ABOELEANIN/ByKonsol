// @vitest-environment jsdom
// MATERIAL TRACE as a person uses it: a lot forward to the books, an export back to its lots and customs regimes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, printed } = vi.hoisted(() => ({ client: { db: {} as object }, printed: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/features/documents/lib/printReport', async real => ({ ...(await real<object>()), printReport: printed }))
import { TraceClient } from '@/features/trace'
import {
  byRegime,
  lotReport,
  regimeName,
  type ExportTrace,
  type Home,
  type LotTrace,
  type Material,
} from '@/features/trace/lib/trace'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => void vi.clearAllMocks())
afterEach(() => page.leave())

const material = (lot_no: string, regime: string | null, qty: number, drawback = 0, discharge = 0): Material => ({
  ...{ item_code: 'YARN', lot_no, name: 'Cotton yarn', uom: 'KG', declaration_no: `ICD-${lot_no}`, regime },
  ...{ qty, drawback, discharge },
})
// the example of the programme: 1,000 units leave, made of 400, 300 and 300 under three regimes
const THREE = [
  material('A', 'DRAWBACK', 400, 400),
  material('B', 'TEMP_ADMISSION', 300, 0, 300),
  material('C', 'HOME_USE', 300),
]
const LOT: LotTrace = {
  lot: {
    ...{ item_code: 'YARN', lot_no: 'A', name: 'Cotton yarn', uom: 'KG', regime: 'DRAWBACK', source: 'RECEIPT' },
    ...{ qty: 400, left_qty: 0, received_on: '2026-02-01', declaration_no: 'ICD-A', site_code: 'CAIRO' },
  },
  places: { raw_qty: 0, wip_qty: 0, made_qty: 0, sold_qty: 0, exported_qty: 400, scrapped_qty: 0, other_qty: 0 },
  cost: { total: 40000, per_unit: 100 },
  steps: [
    { place: 10, kind: 'ORDER', day: null, reference: 'PO-1', detail: null, qty: null, uom: null, by: null },
    {
      place: 100,
      kind: 'EXPORTED',
      day: '2026-03-01',
      reference: 'ECD-1',
      detail: 'SHIRT',
      qty: 400,
      uom: 'KG',
      by: 'Mona',
    },
  ],
  materials: [],
}
const EXPORT: ExportTrace = {
  ...{ consumption_id: 7, item_code: 'SHIRT', lot_no: 'S-1', qty: 1000, uom: 'PCS', as_of: '2026-03-01' },
  ...{ declaration_no: 'ECD-1', recipe: 'v2', materials: THREE },
}
const HOME: Home = {
  lots: [LOT.lot],
  exports: [{ ...EXPORT, name: 'Shirt' }],
  balances: [
    { item_code: 'YARN', name: null, uom: 'KG', regime: 'DRAWBACK', lots: 1, qty: 400, left_qty: 0 },
    { item_code: 'YARN', name: null, uom: 'KG', regime: 'HOME_USE', lots: 1, qty: 300, left_qty: 120 },
  ],
}
async function open(answers: object = {}) {
  server = fakeDb({
    'rpc.fn_trace_home': HOME,
    'rpc.fn_trace_lot': LOT,
    'rpc.fn_trace_export': EXPORT,
    ...answers,
  })
  client.db = server.db
  page = await partOf(TraceClient, {})
}

describe('the way of a material', () => {
  it('an export goes back to its regimes: the drawback is never more than the drawback goods', async () => {
    await open()
    await page.press('EXPORTS')
    await page.press('SHOW')
    expect(server.last('rpc.fn_trace_export', 'call')).toEqual({ p_consumption: 7 })
    expect(byRegime(THREE)).toEqual([
      { regime: 'DRAWBACK', lots: 1, qty: 400, drawback: 400, discharge: 0 },
      { regime: 'TEMP_ADMISSION', lots: 1, qty: 300, drawback: 0, discharge: 300 },
      { regime: 'HOME_USE', lots: 1, qty: 300, drawback: 0, discharge: 0 },
    ])
    expect(document.body.textContent).toContain('WHAT THE REGIMES ALLOW')
    await page.press('PDF IN ENGLISH')
    expect(printed.mock.calls[0]?.[0].parts.map((p: { title: string }) => p.title)).toEqual(['Export', 'Made of'])
  })

  it('a lot goes forward to the export, with its cost and where it is now', async () => {
    await open()
    await page.press('SHOW')
    expect(server.last('rpc.fn_trace_lot', 'call')).toEqual({ p_item: 'YARN', p_lot: 'A' })
    const shown = document.body.textContent
    for (const word of ['Purchase order', 'PO-1', 'Exported in goods', 'ECD-1', 'LANDED COST', '40,000.00'])
      expect(shown).toContain(word)
    expect(lotReport({ ...LOT, materials: THREE }).map(p => p.rows.length)).toEqual([1, 2, 3])
    await page.press('CLOSE')
    expect(document.body.textContent).not.toContain('Exported in goods')
  })

  it('a lot without cost, places or steps says so', async () => {
    await open({ 'rpc.fn_trace_lot': { ...LOT, cost: null, places: null, steps: [], materials: THREE } })
    await page.press('SHOW')
    expect(document.body.textContent).toContain('No steps recorded yet.')
    expect(document.body.textContent).toContain('MADE OF')
  })

  it('one material keeps a balance for each regime', async () => {
    await open()
    await page.press('BALANCE BY CUSTOMS REGIME')
    const cells = [...page.at.querySelectorAll('td')].map(td => td.textContent)
    expect(cells.filter(c => c === regimeName('HOME_USE') || c === regimeName('DRAWBACK'))).toHaveLength(2)
    expect(cells).toContain('120 KG')
    expect(regimeName(null)).toBe('No customs regime')
  })

  it('looks for what is typed', async () => {
    await open()
    await page.type(' ICD-A ')
    await page.press('SEARCH')
    expect(server.last('rpc.fn_trace_home', 'call')).toEqual({ p_find: 'ICD-A' })
  })

  it('says why nothing is shown', async () => {
    await open({ 'rpc.fn_trace_home': { lots: [], exports: [], balances: [] } })
    expect(page.text()).toContain('No lots found.')
    await page.press('EXPORTS')
    expect(page.text()).toContain('No exports found.')
    await page.press('BALANCE BY CUSTOMS REGIME')
    expect(page.text()).toContain('No imported material found.')
    await page.leave()
    await open({ 'rpc.fn_trace_lot': { error: { message: 'Lot not found' } } })
    await page.press('SHOW')
    expect(document.body.textContent).toContain('Lot not found')
  })
})
