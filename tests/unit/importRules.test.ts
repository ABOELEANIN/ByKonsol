import { afterEach, describe, expect, it, vi } from 'vitest'
import { readWithAi } from '@/features/orders/data/aiImport'
import {
  checkOrders,
  exportRowsOf,
  importPayload,
  importSummary,
  isReady,
  previewAfter,
  rowChunks,
  saveInBatches,
} from '@/features/orders/lib/importRules'
import { EMPTY_MAPPING, profileName, samples, stillNeeded, withSource } from '@/features/orders/lib/mappingRules'
import type { ParsedOrder } from '@/features/orders/lib/ordersExcel'
import type { Order, Party } from '@/features/orders/lib/ordersShared'
import { cellText } from '@/shared/lib/excel'

const party = (p: Partial<Party> = {}): Party => ({
  ...{ id: 'p1', key: 'DEL', active: true, name: 'Delta  Mills', tax_id: '900-000-001', country_code: 'EG' },
  ...{ category: 'VENDOR', verified: true, approval: 'approved' as const },
  ...p,
})
const line = { line_no: 1, item_code: 'A', description_ar: '', description_en: 'Flour', uom: 'KGM' }
const order = (p: Partial<ParsedOrder> = {}): ParsedOrder => ({
  ...{ row: 1, problems: [], order_no: 'PO-9', order_date: '2026-12-23', incoterm: '', currency: 'USD' },
  stakeholder: { tax_id: '900000001', name: 'Other name', country: 'EG' },
  lines: [{ ...line, qty: 1, hs_code: '', unit_price: 2 }],
  ...p,
})
const lists = { parties: [party()], incoterms: [{ code: 'FOB', name: '' }], uoms: [{ code: 'KGM', name: '' }] }
const check = (...o: Partial<ParsedOrder>[]) => checkOrders(o.map(order), lists).map(x => x.problems)

describe('an uploaded order', () => {
  it('finds its external organization by tax ID, then by name', () => {
    expect(checkOrders([order()], lists)[0]).toMatchObject({ stakeholder_id: 'p1', partner_key: 'DEL', problems: [] })
    const byName = order({ stakeholder: { tax_id: '', name: ' delta mills ', country: 'EG' } })
    expect(checkOrders([byName], lists)[0]!.partner_key).toBe('DEL')
    const two = [party({ id: '', key: 'OLD', active: false }), party({ id: '', key: 'B' }), party({ key: 'C' })]
    expect(checkOrders([order()], { ...lists, parties: two })[0]!.partner_key).toBe('C')
  })
  it('names what is wrong in its head', () => {
    const nobody = { tax_id: '', name: '', country: 'EG' }
    expect(check({ stakeholder: nobody })).toEqual([['No external organization name or tax ID']])
    expect(check({ stakeholder: { ...nobody, tax_id: '5' } })).toEqual([['New external organization: add the name']])
    expect(check({ order_no: '', order_date: '1/2/26', incoterm: 'XXX', lines: [] })[0]).toEqual([
      ...['Order number is missing', 'Order date is missing or not a date', 'Unknown Incoterm "XXX"'],
      'No goods & services',
    ])
    expect(check({ incoterm: 'FCA' })).toEqual([
      ['FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)'],
    ])
    expect(check({ approved_by: 'Mona' })).toEqual([['The day of the approval is missing']])
    expect(check({ approved_on: '2026-12-02' })).toEqual([
      ['Who approved the order, or the approval number, is missing'],
    ])
    expect(check({ approved_on: '2026-12-02', approval_ref: '7' })).toEqual([[]])
    const refused = checkOrders([order()], { ...lists, parties: [party({ approval: 'rejected' })] })
    expect(refused[0]!.problems).toEqual(['Delta  Mills was rejected as an external organization'])
  })
  it('names what is wrong in its lines, and an order that is in the file twice', () => {
    const bad = { line_no: 1, item_code: '', description_ar: '', description_en: '', uom: 'BOX', hs_code: '' }
    const none = { ...bad, line_no: 0, uom: '' }
    const lines = [
      { ...bad, qty: 1, unit_price: 0 },
      { ...bad, qty: 0, unit_price: NaN },
      { ...none, qty: 1, unit_price: 1 },
    ]
    expect(check({ lines }, {})).toEqual([
      [
        'Line 1: check goods/service code, description, UOM "BOX"',
        'Line 1: check repeated line number, goods/service code, description, UOM "BOX", QTY, unit price',
        'Line ?: check line number, goods/service code, description, UOM',
      ],
      ['This order appears twice in the file'],
    ])
    expect(isReady(order())).toBe(true)
  })
  it('is sent with the organization it found, or a new one', () => {
    const found = checkOrders([order()], lists)[0]!
    expect(importPayload(found, 'PO', 'skip')).toMatchObject({ stakeholder_id: 'p1', on_existing: 'skip' })
    expect(importPayload(found, 'PO', 'skip').stakeholder).toBeUndefined()
    expect(importPayload({ ...found, stakeholder_id: undefined }, 'PO', 'skip').partner_key).toBe('DEL')
    expect(importPayload(order(), 'SO', 'update').stakeholder).toMatchObject({
      name: 'Other name',
      category: 'CUSTOMER',
    })
    expect(importPayload(order(), 'PO', 'update').stakeholder).toMatchObject({ category: 'VENDOR' })
  })
  it('is counted in the message afterwards', () => {
    expect(importSummary({ saved: 1, skipped: 0, failures: [] }, [order()], 'skip')).toBe('1 order imported')
    const noTax = order({ stakeholder: { tax_id: '', name: 'X', country: 'EG' } })
    expect(importSummary({ saved: 2, skipped: 3, failures: ['x'] }, [noTax], 'update')).toBe(
      '2 orders imported or updated, 3 already in the portal skipped, 1 failed. External organizations without a tax ID got a temporary ID; verify them at the top of the page',
    )
  })
  it('of the screen has no empty values in the export', () => {
    const o = {
      order_no: '1',
      notes: null,
      incoterm: null,
      currency: null,
      stakeholders: null,
      lines: [{ hs_code: null }],
    }
    expect(exportRowsOf([o as unknown as Order])[0]).toMatchObject({
      ...{ notes: '', incoterm: '', currency: '', stakeholder_tax: '', stakeholder_name: '' },
      lines: [{ description_ar: '', description_en: '', hs_code: '' }],
    })
  })
})

describe('matching columns', () => {
  it('needs each required field; the same value for every row counts once it is filled in', () => {
    expect(stillNeeded(EMPTY_MAPPING)).toEqual([
      ...['Order number', 'Order date', 'Internal goods/service code', 'UOM', 'Quantity'],
      ...['External organization name or tax ID', 'Unit price or line total', 'a description'],
    ])
    const fixed = withSource(EMPTY_MAPPING, 'uom', 'fixed')
    expect(stillNeeded(fixed)).toContain('UOM')
    expect(stillNeeded({ ...fixed, fields: { uom: { fixed: 'KGM' } } })).not.toContain('UOM')
    expect(stillNeeded(withSource(fixed, 'uom', '0'))).not.toContain('UOM')
    expect(withSource(fixed, 'uom', '').fields).toEqual({})
  })
  it('shows three different examples, and names the mapping after the file', () => {
    expect(samples([['a'], ['a'], [' '], ['b'], [], ['c'], ['d']], 0)).toEqual(['a', 'b', 'c'])
    expect(['PO_LINES_20261223.xlsx', '2026.csv'].map(profileName)).toEqual(['PO LINES', 'Report'])
  })
  it('gives the AI 60 rows at a time, with the titles on every part', () => {
    const parts = rowChunks(Array.from({ length: 61 }, (_, i) => [`r${i}`, 'x']))
    expect(parts.map(p => p.text!.split('\n').length)).toEqual([60, 2])
    expect(parts[1]!.text).toBe('r0\tx\nr60\tx')
  })
})

describe('the answers of the AI', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('stay in the order of the file, and a lost part does not lose the others', async () => {
    vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
      const { part } = JSON.parse(body)
      if (part === 2) throw new TypeError('no connection')
      await new Promise(go => setTimeout(go, part === 1 ? 20 : 0))
      const ok = part !== 4
      return { ok, json: async () => (ok ? { rows: [{ order_no: `${part}` }] } : { error: 'Too many requests' }) }
    })
    const done: number[] = []
    const scope = { kind: 'PO', company: 'c', fileName: 'f' }
    const answers = await readWithAi([{}, {}, {}, {}], scope, n => done.push(n))
    expect(answers.flatMap(a => a.rows.map(r => r.order_no))).toEqual(['1', '3'])
    expect(answers.map(a => a.error)).toEqual([undefined, 'Part 2 could not be read', undefined, 'Too many requests'])
    expect(done).toEqual([0, 1, 2, 3, 4])
  })
})

it('a cell is read as a person sees it, also when a formula gives a date', () => {
  const day = new Date('2026-12-23T00:00:00Z')
  const rich = { richText: [{ text: 'a' }, { text: 'b' }] }
  expect([null, 5, day, { formula: 'x', result: day }, { text: rich }, { error: '#N/A' }, true].map(cellText)).toEqual([
    ...['', '5', '2026-12-23', '2026-12-23', 'ab', '', 'true'],
  ])
})

describe('saving an upload', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => order({ row: i + 1, order_no: `PO-${i + 1}` }))
  const saves = (refused: string[]) =>
    vi.fn(async (part: ParsedOrder[]) => {
      const bad = part.find(o => refused.includes(o.order_no))
      return bad
        ? { saved: 0, skipped: 0, wrong: `${bad.order_no} refused` }
        : { saved: part.length - 1, skipped: 1, wrong: '' }
    })

  it('goes in batches of a hundred and says how far it is', async () => {
    const save = saves([])
    const say = vi.fn()
    expect(await saveInBatches(rows(250), save, say)).toEqual({ saved: 247, skipped: 3, failures: [], refused: [] })
    expect(save.mock.calls.map(([part]) => part.length)).toEqual([100, 100, 50])
    expect(say.mock.calls.flat()).toEqual([0, 100, 200])
  })
  it('saves the others of a batch one by one when one is refused, and names the refused one', async () => {
    const save = saves(['PO-101'])
    const result = await saveInBatches(rows(103), save, () => {})
    expect(save).toHaveBeenCalledTimes(1 + 1 + 3)
    expect(result).toMatchObject({ saved: 99, skipped: 3, failures: ['PO-101 refused'] })
    expect(result.refused.map(o => o.row)).toEqual([101])
  })
  it('keeps the refused and the unfinished orders in the preview, and closes it when all went in', async () => {
    const orders = [...rows(3), order({ row: 4, problems: ['Order number is missing'] })]
    const preview = { orders, problems: [], notes: [], file: 'a.csv', ai: false }
    const result = await saveInBatches(orders.filter(isReady), saves(['PO-2']), () => {})
    const left = previewAfter(preview, result)
    expect(left?.orders.map(o => o.row)).toEqual([2, 4])
    expect(left?.failures).toEqual(['PO-2 refused'])
    expect(previewAfter(preview, { ...result, failures: [], refused: [] })).toBeNull()
    expect(previewAfter(null, result)).toBeNull()
  })
})
