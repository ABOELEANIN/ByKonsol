// The department portals: which portals a person has, the figures, the filters and the breakdown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALL,
  breakdownOf,
  byOrganization,
  filterSteps,
  isLate,
  isOpen,
  portalToOpen,
  portalsOf,
  stats,
  type QueueRow,
} from '@/features/work/lib/queue'

const NOW = new Date('2026-12-23T10:00:00Z')
const day = (n: number) => new Date(NOW.getTime() + n * 86400000).toISOString()
const row = (more: Partial<QueueRow> = {}): QueueRow => ({
  ...{ shipment_step_id: 'x', status: 'PENDING', due_at: null, started_at: null, completed_at: null, step_id: 's' },
  ...{ step_name: 'Unload', step_description: null, phase_name: 'Arrival', process_name: 'Import' },
  ...{ shipment_id: 'ship1', shipment_reference: 'SHIP-1', customer_company_id: 'c1', customer_company: 'Nile Foods' },
  ...{ department_id: 'd1', department_name: 'Warehouse', record_count: 0, has_form: false },
  ...{ function_id: null, function_name: null },
  ...more,
})

beforeEach(() => vi.useFakeTimers({ now: NOW }))
afterEach(() => vi.useRealTimers())

describe('open and late steps', () => {
  it('completed and skipped steps are not open', () => {
    expect(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'].filter(status => isOpen({ status }))).toEqual([
      'PENDING',
      'IN_PROGRESS',
    ])
  })
  it('a step is late after its date, and never when it is finished or has no date', () => {
    expect(isLate(row({ due_at: day(-1) }))).toBe(true)
    expect(isLate(row({ due_at: day(1) }))).toBe(false)
    expect(isLate(row())).toBe(false)
    expect(isLate(row({ due_at: day(-1), status: 'COMPLETED' }))).toBe(false)
  })
})

describe('the figures', () => {
  it('counts each step where it belongs', () => {
    const s = stats([
      row({ due_at: day(-1) }),
      row({ due_at: day(7), status: 'IN_PROGRESS' }),
      row({ due_at: day(8), shipment_id: 'ship2' }),
      row({ status: 'COMPLETED', completed_at: day(-30), shipment_id: 'ship3' }),
      row({ status: 'COMPLETED', completed_at: day(-31) }),
      row({ status: 'COMPLETED' }),
    ])
    expect(s).toEqual({ open: 3, inProgress: 1, overdue: 1, dueSoon: 1, done30: 1, shipments: 2 })
  })
  it('is all zero without steps', () => {
    expect(stats([])).toEqual({ open: 0, inProgress: 0, overdue: 0, dueSoon: 0, done30: 0, shipments: 0 })
  })
})

describe('the portals of a person', () => {
  const own = [
    { id: 'd2', name: 'Sales' },
    { id: 'd1', name: 'Purchasing' },
  ]
  it('are the own departments and those that work arrives from, by name', () => {
    const depts = portalsOf(own, [row({ department_id: 'ME', department_name: 'Assigned to me' }), row()])
    expect(depts).toEqual([
      { id: 'ME', name: 'Assigned to me' },
      { id: 'd1', name: 'Purchasing' },
      { id: 'd2', name: 'Sales' },
    ])
  })
  it('the open one stays, then the one in the address, then all together', () => {
    expect(portalToOpen('d1', 'd2', own)).toBe('d1')
    expect(portalToOpen('gone', 'd2', own)).toBe('d2')
    expect(portalToOpen('', 'gone', own)).toBe(ALL)
    expect(portalToOpen(ALL, '', own)).toBe(ALL)
  })
  it('all together exists only with more than one department', () => {
    expect(portalToOpen(ALL, ALL, [own[0]])).toBe('d2')
    expect(portalToOpen('', '', [])).toBe('')
  })
})

describe('the list', () => {
  const rows = [
    row({ shipment_step_id: '1' }),
    row({ shipment_step_id: '2', status: 'COMPLETED', shipment_reference: 'AB-7' }),
    row({ shipment_step_id: '3', customer_company_id: 'c2', process_name: 'Export' }),
  ]
  const ids = (f: Partial<Parameters<typeof filterSteps>[1]>) =>
    filterSteps(rows, { company: '', status: 'ALL', q: '', ...f }).map(r => r.shipment_step_id)
  it('filters by organization, status and words', () => {
    expect(ids({})).toEqual(['1', '2', '3'])
    expect(ids({ company: 'c2' })).toEqual(['3'])
    expect(ids({ status: 'OPEN' })).toEqual(['1', '3'])
    expect(ids({ status: 'COMPLETED' })).toEqual(['2'])
    expect(ids({ q: 'ab-7' })).toEqual(['2'])
    expect(ids({ q: 'EXPORT' })).toEqual(['3'])
    expect(ids({ q: 'unload', company: 'c1', status: 'OPEN' })).toEqual(['1'])
  })
  it('keeps two organizations with the same name apart', () => {
    expect(byOrganization(rows).map(g => [g.id, g.name, g.items.length])).toEqual([
      ['c1', 'Nile Foods', 2],
      ['c2', 'Nile Foods', 1],
    ])
  })
})

describe('the breakdown', () => {
  const depts = [
    { id: 'd1', name: 'Warehouse' },
    { id: 'd2', name: 'Sales' },
    { id: 'd3', name: 'Accounting' },
  ]
  const rows = [
    row(),
    row({ process_name: 'Export', status: 'COMPLETED' }),
    row({ department_id: 'd4', department_name: 'Other' }),
  ]
  const short = (tab: string) => breakdownOf(rows, tab, depts).map(b => [b.id, b.name, b.s.open])
  it('names every department on the consolidated portal, most open steps first', () => {
    expect(short(ALL)).toEqual([
      ['d4', 'Other', 1],
      ['d1', 'Warehouse', 1],
      ['d3', 'Accounting', 0],
      ['d2', 'Sales', 0],
    ])
  })
  it('names the processes on the portal of one department', () => {
    expect(short('d1')).toEqual([
      ['Import', 'Import', 2],
      ['Export', 'Export', 0],
    ])
  })
})
