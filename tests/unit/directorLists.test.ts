import { describe, expect, it } from 'vitest'
import { LISTS, filterText, matchingPartners, type DirRow } from '@/features/director/lib/directorLists'

const row = (more: Record<string, unknown>) => ({ tenant_id: 't', ...more }) as DirRow
const shown = (tab: keyof typeof LISTS, r: DirRow) =>
  Object.fromEntries(LISTS[tab].columns.map(c => [c.head, c.show(r)]))

describe("the lists of the director's desk", () => {
  it('shows the fields of each list', () => {
    expect(shown('EXTERNAL ORGANIZATIONS', row({ key: 'V1', name: 'Mill', type: 'VND', country: 'EG' }))).toEqual({
      CODE: 'V1',
      'EXTERNAL ORGANIZATION': 'Mill',
      TYPE: 'VND',
      COUNTRY: 'EG',
      STATUS: 'INACTIVE',
    })
    expect(shown('GOODS & SERVICES', row({ item_code: 'I1', type_code: 'RAW' })).TYPE).toBe('RAW')
    expect(shown('GOODS & SERVICES', row({ item_code: 'I1', type_code: 'RAW', type_name: 'Raw goods' })).TYPE).toBe(
      'Raw goods',
    )
    expect(shown('LOCATIONS & SITES', row({ code: 'L1', data: { LOC_NAME: 'Yard', CITY: 'Suez' } }))).toMatchObject({
      CODE: 'L1',
      NAME: 'Yard',
      CITY: 'Suez',
      ADDRESS: undefined,
    })
    expect(shown('SHIPMENTS', row({ id: 's', due_at: '2026-01-02T10:00:00Z' })).DUE).toBe('2026-01-02')
    expect(shown('SHIPMENTS', row({ id: 's' })).DUE).toBe('')
  })

  it('leads to the page where the work is done, and gives every row its own key', () => {
    expect(LISTS.SHIPMENTS.page(row({ id: 's7' }))).toBe('/shipments/s7')
    expect(LISTS['PURCHASE ORDERS'].page(row({}))).toBe('/orders/purchase')
    expect(LISTS['SALES ORDERS'].page(row({}))).toBe('/orders/sales')
    expect(LISTS['LOCATIONS & SITES'].key(row({ code: 'L1' }), 3)).toBe('tL1')
    expect(LISTS['LOCATIONS & SITES'].key(row({}), 3)).toBe('t3')
    expect(LISTS.SHIPMENTS.key(row({ id: 's7' }), 0)).toBe('s7')
  })

  it('finds external organizations by name or code, and cleans a filter text', () => {
    const rows = [row({ name: 'Delta Mills', key: 'V1' }), row({ name: 'Nile', key: 'C9' }), row({ key: null })]
    expect(matchingPartners(rows, ' ')).toBe(rows)
    expect(matchingPartners(rows, 'MILL')).toEqual([rows[0]])
    expect(matchingPartners(rows, 'c9')).toEqual([rows[1]])
    expect(filterText(' 10,5 (left) ')).toBe('10 5  left ')
  })
})
