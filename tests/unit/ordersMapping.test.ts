// Order import from ERP exports (R-001): CSV reading and column suggestions.
import { describe, expect, it } from 'vitest'
import { looksLikeHeader, suggestFromHeader } from '@/features/orders/lib/ordersMapping'
import { parseCsv } from '@/shared/lib/sheet'

describe('parseCsv', () => {
  it('handles quotes, commas and line breaks inside quotes', () => {
    expect(parseCsv('a,b\n"x, y","line1\nline2"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'line1\nline2'],
    ])
  })
  it('detects semicolon separators and strips a BOM', () => {
    expect(parseCsv('\uFEFFno;qty\nPO1;5')).toEqual([
      ['no', 'qty'],
      ['PO1', '5'],
    ])
  })
})

describe('header detection and suggestions', () => {
  const rows = parseCsv('Order No,Order Date,Supplier,Item Code,UOM,Qty\nPO-1,2026-12-01,Acme,IT-9,KGM,4')
  it('sees a header row', () => expect(looksLikeHeader(rows)).toBe(true))
  it('maps obvious columns', () => {
    const f = suggestFromHeader(rows[0])
    expect(f.order_no?.col).toBe(0)
    expect(f.qty?.col).toBe(5)
  })
  it('finds the approval that a report brings along', () => {
    const f = suggestFromHeader(['PO No', 'Release Date', 'Released by', 'Approval No', 'اعتمده'])
    expect([f.approved_on?.col, f.approved_by?.col, f.approval_ref?.col]).toEqual([1, 2, 3])
  })
})
