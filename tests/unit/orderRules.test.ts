// The order lists and the order editor: what is shown, totals, and what is missing before an order can be saved.
import { describe, expect, it } from 'vitest'
import type { SharedOrder } from '@/features/orders/components/OrderLinks'
import {
  draftOf,
  draftProblems,
  draftTotalOf,
  emptyDraft,
  nextLine,
  ownOrders,
  partyLabel,
  partyOf,
  payloadOf,
  theirOrders,
  totalOf,
  type Draft,
  type OrderFilter,
} from '@/features/orders/lib/orderRules'
import { blankLine, type Line, type Order } from '@/features/orders/lib/ordersShared'

const line = (more: Partial<Line> = {}): Line => ({
  ...blankLine(1),
  ...{ item_code: 'FLOUR', description_en: 'Flour', uom: 'KG', qty: 3, unit_price: 0.335 },
  ...more,
})
const order = (order_no: string, more: Partial<Order> = {}): Order => ({
  ...{ id: order_no, tenant_id: 't', stakeholder_id: 's', order_no, order_date: '2026-12-01', incoterm: 'FOB' },
  ...{ currency: 'USD', status: 'open', notes: null, created_at: '', entry_source: 'MANUAL', lines: [line()] },
  stakeholders: { name: 'Delta Mills', tax_id: '100000002', country_code: 'EG' },
  ...more,
})

describe('totals', () => {
  it('uses the total of the line when it has one, rounded to two places otherwise', () => {
    expect(totalOf({ lines: [line(), line({ total_price: 7 })] })).toBe(8.01)
    expect(draftTotalOf({ lines: [line(), line({ qty: Number.NaN })] })).toBe(1.01)
    expect(draftTotalOf(null)).toBe(0)
  })
})

describe('the filters', () => {
  const all: OrderFilter = { q: '', status: '', origin: '', src: 'all' }
  const own = [
    order('PO-1'),
    order('PO-2', {
      status: 'cancelled',
      entry_source: 'SOURCE',
      lines: [line({ hs_code: '1101', description_ar: 'دقيق' })],
    }),
    order('PO-3', { entry_source: null, stakeholders: null, incoterm: null }),
  ]
  const ids = (f: Partial<OrderFilter>) => ownOrders(own, { ...all, ...f }).map(o => o.order_no)
  it.each([
    [{}, ['PO-1', 'PO-2', 'PO-3']],
    [{ status: 'cancelled' }, ['PO-2']],
    [{ origin: 'MANUAL' }, ['PO-1']],
    [{ origin: 'NONE' }, ['PO-3']],
    [{ q: ' delta ' }, ['PO-1', 'PO-2']],
    [{ q: '100000002' }, ['PO-1', 'PO-2']],
    [{ q: '1101' }, ['PO-2']],
    [{ q: 'دقيق' }, ['PO-2']],
    [{ src: 'shared' }, []],
    [{ src: 'ours' }, ['PO-1', 'PO-2', 'PO-3']],
  ] as [Partial<OrderFilter>, string[]][])('own orders with %j', (f, expected) => expect(ids(f)).toEqual(expected))
  it('orders of others: by status and words, not with OURS ONLY', () => {
    const theirs: SharedOrder = {
      ...{ id: 'x', tenant_id: 'n', their_kind: 'PO', order_no: 'S-1', order_date: '2026-12-01', status: 'open' },
      ...{ currency: 'USD', incoterm: 'CIF', company: 'Nile Foods', company_tax: '1', company_country: 'EG' },
      ...{ lines: [{ ...line(), total_price: 1 }], links: [] },
    }
    const shared = [theirs]
    const count = (f: Partial<OrderFilter>) => theirOrders(shared, { ...all, ...f }).length
    expect([count({}), count({ q: 'nile' }), count({ q: 'cif' }), count({ q: 'flour' })]).toEqual([1, 1, 1, 1])
    expect([count({ src: 'ours' }), count({ status: 'cancelled' }), count({ q: 'delta' })]).toEqual([0, 0, 0])
  })
})

describe('external organizations of Master Data', () => {
  it('one that is not used yet counts as approved and verified', () => {
    const p = partyOf({ key: 'V1', name: 'Fresh', verified: false })
    expect(p).toMatchObject({ id: '', active: true, verified: true, approval: 'approved', country_code: 'EG' })
    expect(partyLabel(p)).toBe('Fresh · V1')
  })
  it('one that is used says itself what it is', () => {
    const p = partyOf({ stakeholder_id: 'x', key: 'V1', name: 'Fresh', tax_id: '9', verified: false, active: false })
    expect(p).toMatchObject({ id: 'x', active: false, verified: false })
    expect(partyLabel(p)).toBe('Fresh · 9 · V1')
  })
})

describe('the editor', () => {
  const good: Draft = { ...draftOf(order('PO-1')) }
  const problems = (d: Partial<Draft>, party: Parameters<typeof draftProblems>[1] = null) =>
    draftProblems({ ...good, ...d }, party, [], [])
  it('an order that is taken for editing is complete', () => {
    expect(problems({})).toEqual([])
    expect(good).toMatchObject({ id: 'PO-1', notes: '', extra: {} })
  })
  it('a new one lacks everything', () => {
    expect(draftProblems(emptyDraft(), null, [], [])).toEqual([
      'choose an external organization',
      'order number',
      'line 1',
    ])
  })
  it.each([
    [{ order_date: '' }, 'order date'],
    [{ approved_by: 'Mona' }, 'day of the approval'],
    [{ approval_ref: '7' }, 'day of the approval'],
    [{ approved_on: '2026-12-02', approved_by: ' ' }, 'who approved the order, or the number of the approval'],
    [{ lines: [] }, 'at least one goods/service line'],
    [{ lines: [line({ line_no: 4, qty: 0 })] }, 'line 4'],
    [{ lines: [line({ unit_price: -1 })] }, 'line 1'],
    [{ lines: [line({ uom: '' })] }, 'line 1'],
    [{ lines: [line({ item_code: ' ' })] }, 'line 1'],
    [{ lines: [line({ description_en: '' })] }, 'line 1'],
  ] as [Partial<Draft>, string][])('%j: %s', (d, problem) => expect(problems(d)).toEqual([problem]))
  it('an Arabic description and a price of 0 are enough', () => {
    expect(problems({ lines: [line({ description_en: '', description_ar: 'دقيق', unit_price: 0 })] })).toEqual([])
  })
  it('a new external organization needs a name and a tax ID', () => {
    const party = { name: 'Fresh', tax_id: ' ', country: 'EG', category: 'VENDOR' }
    expect(problems({ stakeholder_id: '' }, party)).toEqual(['give the new external organization a name and tax ID'])
    expect(problems({ stakeholder_id: '' }, { ...party, tax_id: '9' })).toEqual([])
  })
  it("names the organization's own columns that must be filled", () => {
    const cols = [
      { col_key: 'a', label: 'BUDGET', is_required: true },
      { col_key: 'b', label: 'COLOUR', is_required: false },
    ]
    const d = { ...good, lines: [line({ line_no: 2 })] }
    expect(draftProblems(d, null, cols, cols)).toEqual(['BUDGET', 'line 2 BUDGET'])
    expect(draftProblems({ ...d, extra: { a: 'x' }, lines: [line({ extra: { a: 1 } })] }, null, cols, cols)).toEqual([])
  })
  it('numbers a new line after the highest one', () => {
    expect(nextLine([line({ line_no: 5 }), line({ line_no: 2 })]).line_no).toBe(6)
    expect(nextLine([]).line_no).toBe(1)
  })
  it('sends the new organization, the chosen one, or its Master Data key', () => {
    const party = { name: 'Fresh', tax_id: '9', country: 'EG', category: 'VENDOR' }
    const who = (d: Partial<Draft>, p: Parameters<typeof payloadOf>[1]) => {
      const { stakeholder_id, partner_key, stakeholder } = payloadOf({ ...good, ...d }, p)
      return [stakeholder_id, partner_key, stakeholder]
    }
    expect(who({ partner_key: 'V1' }, null)).toEqual(['s', undefined, undefined])
    expect(who({ stakeholder_id: '', partner_key: 'V1' }, null)).toEqual([undefined, 'V1', undefined])
    expect(who({ partner_key: 'V1' }, party)).toEqual([undefined, undefined, party])
  })
})
