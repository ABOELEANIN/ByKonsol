// The page of a shipment in 5 groups and 22 tabs (docs/adr/0094): who has which tab, and what its lists show.
import { describe, expect, it } from 'vitest'
import { askOf, fileOf, tablesOf } from '@/features/shipments/lib/tabRows'
import { groupOf, groupsFor, openTab, tabHref } from '@/features/shipments/lib/tabs'

const all = { customs: true, costs: true, landed: true, more: true }
const keys = (...a: Parameters<typeof groupsFor>) => groupsFor(...a).flatMap(g => g.tabs.map(t => t.key))
const cells = (tab: string, answer: object, n = 0) => tablesOf(tab, answer)[n].rows.map(r => r.cells)

describe('the tabs', () => {
  it('are 22 in 5 groups, and follow the modules', () => {
    expect(groupsFor(all, false)).toHaveLength(5)
    expect(keys(all, false)).toHaveLength(22)
    expect(groupsFor({ ...all, customs: false }, false).map(g => g.key)).not.toContain('CUSTOMS')
    expect(keys({ ...all, landed: false }, false)).not.toContain('LANDED')
    expect(keys(null, false)).toHaveLength(10)
  })
  it('of a shipping request are five', () => {
    expect(keys(all, true)).toEqual(['OVERVIEW', 'ORDERS', 'DOCUMENTS', 'DETAILS', 'BOOKING'])
  })
  it('open by their address, else the overview', () => {
    const groups = groupsFor({ ...all, customs: false }, false)
    expect(openTab(groups, 'BOOKING')).toBe('BOOKING')
    expect(openTab(groups, 'HS')).toBe('OVERVIEW')
    expect(openTab(groups, undefined)).toBe('OVERVIEW')
    expect(groupOf(groups, 'BOOKING').key).toBe('TRANSPORT')
    expect(groupOf(groups, 'HS').key).toBe('OVERVIEW')
    expect([tabHref('s', 'OVERVIEW'), tabHref('s', 'HS')]).toEqual(['/shipments/s', '/shipments/s?tab=HS'])
  })
})

describe('the lists of a tab', () => {
  it('ask the database only where they show something', () => {
    expect([askOf('HS'), askOf('INVOICES'), askOf('BOOKING')]).toEqual(['HS', 'CST_CHECKS', null])
    expect(tablesOf('HS', null)).toEqual([])
  })
  it('say when the HS codes differ, and what Customs thinks', () => {
    const row = { id: 'A', item: 'A', name: 'Tea', product: ['0902'], order: [], invoice: ['090210'], declared: [] }
    const [one, two] = cells('HS', {
      rows: [
        { ...row, origin: 'EG', differs: true, state: 'OK', by: 'Mona', on: '2027-01-01' },
        { ...row, name: 'A', differs: false, state: null },
      ],
    })
    expect(one[0].v).toBe('A · Tea')
    expect(one[3].v).toBe('090210')
    expect(one[6]).toEqual({ w: 'The HS codes differ', tone: 'bad' })
    expect(one[7]).toEqual({ w: 'Confirmed', tone: 'good' })
    expect(one[8].v).toBe('Mona · 2027-01-01')
    expect(two[0].v).toBe('A')
    expect([two[6].w, two[7].w]).toEqual(['The HS codes agree', 'Not checked yet'])
  })
  it('of papers show only the checks of that paper', () => {
    const rows = [
      { kind: 'INVOICE', title: 'I-1', state: 'BACK', why: 'Wrong name' },
      { kind: 'HS', title: 'A', state: 'OPEN' },
    ]
    const shown = cells('INVOICES', { rows })
    expect(shown).toHaveLength(1)
    expect([shown[0][1].v, shown[0][2].w, shown[0][3].t]).toEqual(['I-1', 'Sent back', 'Wrong name'])
  })
  it('say what happened in words', () => {
    const at = '2027-01-01T10:00:00Z'
    const shown = cells('HISTORY', {
      rows: [
        { id: 1, at, of: 'CREATED', detail: 'S-1' },
        { id: 2, at, of: 'CUSTOMS', what: 'RELEASED' },
        { id: 3, day: '2027-01-02', of: 'CHECK', what: 'HS' },
        { id: 4, at, of: 'DATE', what: 'Loaded' },
        { id: 5, at, of: 'STEP', detail: 'Unload' },
      ],
    })
    expect(shown.map(c => c[1].w ?? c[1].t)).toEqual([
      ...['Shipment created', 'Released by customs', 'HS code of the goods', 'Loaded', 'Step done'],
    ])
    expect([shown[0][0].at, shown[2][0].v]).toEqual([at, '2027-01-02'])
  })
  it('say why a container cannot leave, and what is paid', () => {
    const box = cells('CONTAINERS', {
      rows: [{ id: 1, no: 'C1', kind: 'CONTAINER', gross: 1200.5, why: 'NOT_RELEASED' }],
    })
    expect([box[0][1].v, box[0][3].v, box[0][8].w]).toEqual([
      ...['CONTAINER', '1,200.5', 'Customs has not released its declaration'],
    ])
    const tax = { id: 1, declaration: 'd', tax: 'VAT', amount: 10, currency: 'EGP', estimate: true, paid: null }
    const assessed = cells('ASSESSMENT', { rows: [tax, { ...tax, no: 'D-1', paid: 10, estimate: false }], events: [] })
    expect([assessed[0][0].w, assessed[0][4].w]).toEqual(['DECLARATION WITHOUT A NUMBER', 'Estimate'])
    expect([assessed[1][0].v, assessed[1][4].v]).toEqual(['D-1', '10 EGP'])
  })
  it('show missing registrations only when there are some', () => {
    expect(tablesOf('APPROVALS', { rows: [], registers: [] })).toHaveLength(1)
    const both = { rows: [{ id: 1, state: 'EXPIRED' }], registers: [{ code: 'GOEIC', until: null }] }
    expect(cells('APPROVALS', both)[0][5].w).toBe('Expired')
    expect(cells('APPROVALS', both, 1)[0][1].w).toBe('Missing')
  })
  it('are complete for every tab with an empty answer', () => {
    for (const tab of ['CST_READINESS', 'CST_NUMBERS', 'DECLARATIONS', 'OBLIGATIONS', 'EXPENSES', 'LANDED'])
      for (const t of tablesOf(tab, { rows: [] })) expect([t.rows, !!t.empty]).toEqual([[], true])
    expect(tablesOf('CST_NUMBERS', { rows: [], exempt: { why: 'x' } })[0].empty).toBe('This shipment needs no ACID.')
  })
  it('have as many cells as headings', () => {
    const r = { id: 1 }
    const lists = ['files', 'declarations', 'goods', 'events', 'securities', 'claims', 'noted', 'registers']
    const answer = { rows: [r], ...Object.fromEntries(lists.map(l => [l, [r]])) }
    for (const tab of keys(all, false).filter(t => askOf(t) === t))
      for (const t of tablesOf(tab, answer))
        for (const row of t.rows) expect(row.cells, t.list).toHaveLength(t.heads.length)
  })
  it('carry the UCRD in the name of the file, else the ACID', () => {
    expect(fileOf('S-1', { acid: 'A', ucr: 'U' })).toBe('S-1_U')
    expect(fileOf('S-1', { acid: 'A', ucr: null })).toBe('S-1_A')
    expect(fileOf('S-1', null)).toBe('S-1')
  })
})
