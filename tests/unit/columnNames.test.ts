import { describe, expect, it } from 'vitest'
import { columnChoices, columnName } from '@/features/work/lib/columnNames'

const pick = (table: string, names: string[], more = {}) =>
  columnChoices(
    { table, value: 'order_no', show: [], ...more },
    names.map(n => ({ n })),
  )

describe('names of the columns in the form builder', () => {
  it.each([
    ['order_date', 'Order date'],
    ['is_optional', 'Optional'],
    ['created_at', 'Created on'],
    ['hs_code', 'HS code'],
    ['name_ar', 'Name in Arabic'],
    ['legal_name_en', 'Legal name in English'],
    ['stakeholder_id', 'External organization (record number)'],
    ['po_line_id', 'Purchase order line (record number)'],
    ['tax_id', 'Tax ID'],
    ['lead_time_days', 'Lead time (days)'],
    ['height_m', 'Height (m)'],
  ])('%s is shown as %s', (column, name) => expect(columnName(column)).toBe(name))

  it('leaves out the columns the app keeps for itself, unless the field uses one', () => {
    const names = ['order_no', 'tenant_id', 'status', 'stakeholder_id']
    expect(pick('public.purchase_orders', names).options.map(o => o.value)).toEqual([
      'order_no',
      'status',
      'stakeholder_id',
    ])
    expect(pick('public.purchase_orders', names).shown).toEqual([{ value: 'status', label: 'Status' }])
    const used = pick('public.purchase_orders', names, {
      show: ['stakeholder_id'],
      filter: { col: 'tenant_id', field: 'x' },
    })
    expect(used.options).toHaveLength(4)
    expect(used.shown.map(o => o.value)).toContain('stakeholder_id')
  })

  it('keeps the column codes of a Master Data list', () => {
    expect(pick('CUS', ['CUS_CODE', 'tenant_id']).options).toEqual([
      { value: 'CUS_CODE', label: 'CUS_CODE' },
      { value: 'tenant_id', label: 'tenant_id' },
    ])
  })
})
