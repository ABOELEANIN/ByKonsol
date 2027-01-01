// The page of a shipment in 5 groups and 22 tabs (docs/adr/0094): who has which tab, and what its lists show.
import { describe, expect, it } from 'vitest'
import { askOf, fileOf, tablesOf } from '@/features/shipments/lib/tabRows'
import { fieldsOf, formOf, type RecordKind, titleOf } from '@/features/shipments/lib/records'
import { groupOf, groupsFor, openOnes, openTab, stateOf, tabHref } from '@/features/shipments/lib/tabs'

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
  it('say whether they are done, open or not needed, and why', () => {
    const states = { PACKING: 'OPEN', INVOICES: 'DONE', CONTAINERS: 'NONE' } as const
    expect(stateOf('PACKING', states)).toMatchObject({
      word: 'Open',
      why: 'The packing list does not hold all goods yet.',
    })
    expect(stateOf('INVOICES', states)).toEqual({ state: 'DONE', word: 'Done', why: null })
    expect(stateOf('CONTAINERS', states)?.why).toContain('container of its own')
    expect([stateOf('HISTORY', states), stateOf('HS', null)]).toEqual([null, null])
    expect(groupsFor(all, false).map(g => openOnes(g, states))).toEqual([0, 1, 0, 0, 0])
  })
  it('have words for every state the database gives', () => {
    const open = ['ORDERS', 'SHIPPING', 'CST_READINESS', 'CST_NUMBERS', 'HS', 'DECLARATIONS', 'APPROVALS', 'ASSESSMENT']
    for (const tab of [...open, 'RELEASE', 'OBLIGATIONS'])
      expect(stateOf(tab, { [tab]: 'OPEN' })?.why, tab).toBeTruthy()
    for (const tab of ['CONTAINERS', 'CST_NUMBERS', 'APPROVALS', 'OBLIGATIONS'])
      expect(stateOf(tab, { [tab]: 'NONE' })?.why, tab).toBeTruthy()
  })
})

describe('the lists that are kept on a tab', () => {
  const KINDS: RecordKind[] = ['PACKING', 'VALUATION', 'APPROVAL', 'INSPECTION', 'ACCEPTED', 'DISPUTE']
  const shown = (kind: RecordKind, v: Record<string, string>) =>
    fieldsOf(kind, v, {})
      .filter(f => !f.when || f.when(v))
      .map(f => f.key)
  it('have a title and boxes, and a new line has its id', () => {
    for (const kind of KINDS) {
      const form = formOf({ kind, choices: {} })
      expect(form.id).toMatch(/^[0-9a-f-]{36}$/)
      expect([!!titleOf(kind), fieldsOf(kind, form, {}).length > 3]).toEqual([true, true])
    }
    expect(formOf({ kind: 'DISPUTE', choices: {} }, { id: 'x', status: 'WON' })).toMatchObject({
      id: 'x',
      status: 'WON',
    })
  })
  it('choose the goods or the declaration by themselves when there is only one', () => {
    const one = [{ value: 'g', label: 'G' }]
    expect(formOf({ kind: 'PACKING', choices: { goods: one } }).line).toBe('g')
    expect(formOf({ kind: 'VALUATION', choices: { declarations: one } }).declaration).toBe('g')
    expect(formOf({ kind: 'PACKING', choices: { goods: [...one, ...one] } }).line).toBeUndefined()
  })
  it('ask only what belongs to the answer', () => {
    expect(shown('VALUATION', { method: '1' })).not.toContain('method_why')
    expect(shown('VALUATION', { method: '3' })).toContain('method_why')
    expect(shown('APPROVAL', { authority: 'OTHER' })).toContain('authority_name')
    expect(shown('INSPECTION', { what: 'SAMPLE' })).toEqual(expect.arrayContaining(['samples', 'laboratory']))
    expect(shown('INSPECTION', { what: 'INSPECTION' })).not.toContain('samples')
    expect(shown('DISPUTE', { status: 'OPEN' })).not.toContain('outcome')
    expect(shown('DISPUTE', { status: 'LOST' })).toEqual(expect.arrayContaining(['outcome', 'closed_on']))
    expect(fieldsOf('APPROVAL', { status: 'REFUSED' }, {}).at(-1)?.label).toBe('REASON')
  })
  it('can be changed only by somebody who may', () => {
    const packs = [{ id: 'p', line: 'g', package_kind: 'DRUM', quantity: 5, uom: 'KG', container_no: null }]
    const goods = [{ id: 'g', item: 'A', quantity: 9, uom: 'KG', packed: 5 }]
    const answer = { rows: [], packs, goods, containers: ['C1'] }
    const [mine, rest] = tablesOf('PACKING', { ...answer, may: true })
    expect(mine.records?.choices.goods).toEqual([{ value: 'g', label: 'A · 9 · KG' }])
    expect(mine.rows[0].form).toMatchObject({ id: 'p', line: 'g', quantity: '5', container_no: '' })
    expect(mine.rows[0].cells[3].w).toBe('Drum')
    expect(rest.rows[0].cells[3].v).toBe('4 KG')
    const [read] = tablesOf('PACKING', { ...answer, may: false })
    expect([read.records, read.rows[0].form]).toEqual([undefined, undefined])
  })
  it('put the accepted value beside the declared one', () => {
    const line = { id: 'l', no: 'D / 1', value: 100, currency: 'USD', accepted: 120, accepted_id: 'a' }
    const lines = [line, { ...line, id: 'm', accepted: null, accepted_id: null }]
    const made = tablesOf('ASSESSMENT', { rows: [], lines, may: true }).at(-1)
    expect(made?.rows.map(r => r.cells[4].v)).toEqual(['20 USD', null])
    expect(made?.rows.map(r => [r.form?.id, r.form?.line, r.form?.value])).toEqual([
      ['a', 'l', '120'],
      ['', 'm', ''],
    ])
  })
  it('say whether the valuation agrees with the declaration', () => {
    const value = { id: 1, price: 90, freight: 15, discounts: 5, total: 100, declared: 100, currency: 'USD', method: 1 }
    const made = tablesOf('DECLARATIONS', { rows: [], values: [value, { ...value, declared: 99 }] })
    const rows = made.find(t => t.list === 'shipment-valuations')?.rows.map(r => r.cells)
    expect(rows?.map(c => c[7].w)).toEqual(['Agrees', 'Differs'])
    expect([rows?.[0][3].v, rows?.[0][4].v]).toEqual(['15', '5'])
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
    const tax = {
      id: 1,
      declaration: 'd',
      tax: 'VAT',
      estimated: 9,
      broker: null,
      amount: 10,
      currency: 'EGP',
      paid: null,
    }
    const assessed = cells('ASSESSMENT', { rows: [tax, { ...tax, no: 'D-1', paid: 10 }], events: [] })
    expect([assessed[0][0].w, assessed[0][3].v]).toEqual(['DECLARATION WITHOUT A NUMBER', '9 EGP'])
    expect([assessed[1][0].v, assessed[1][5].v, assessed[1][6].v]).toEqual(['D-1', '10 EGP', '10 EGP'])
  })
  it('show missing registrations only when there are some', () => {
    expect(tablesOf('APPROVALS', { rows: [], registers: [] })).toHaveLength(2)
    const both = { rows: [{ id: 1, state: 'EXPIRED' }], registers: [{ code: 'GOEIC', until: null }] }
    expect(cells('APPROVALS', both, 1)[0][5].w).toBe('Expired')
    expect(cells('APPROVALS', both, 2)[0][1].w).toBe('Missing')
  })
  it('are complete for every tab with an empty answer', () => {
    for (const tab of ['CST_READINESS', 'CST_NUMBERS', 'DECLARATIONS', 'OBLIGATIONS', 'EXPENSES', 'LANDED'])
      for (const t of tablesOf(tab, { rows: [] })) expect([t.rows, !!t.empty]).toEqual([[], true])
    expect(tablesOf('CST_NUMBERS', { rows: [], exempt: { why: 'x' } })[0].empty).toBe('This shipment needs no ACID.')
  })
  it('have as many cells as headings', () => {
    const r = { id: 1 }
    const lists = [
      'files',
      'declarations',
      'goods',
      'events',
      'securities',
      'claims',
      'noted',
      'registers',
      'packs',
      'company',
      'values',
    ]
    lists.push('corrections', 'asked', 'inspections', 'lines', 'control', 'entitled', 'stops', 'disputes', 'invoiced')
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
