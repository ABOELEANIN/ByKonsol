// @vitest-environment jsdom
// Customs bonded warehouses and transit: where goods lie, counts with the decision of customs, and transits that are late.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { BondedClient } from '@/features/bonded'
import {
  decideFields,
  gapOf,
  inOrder,
  isTransfer,
  placeFields,
  placeForm,
  sheetOf,
  sheetToSave,
  waiting,
  warehouseToSave,
  type Count,
  type CountLine,
  type Goods,
  type Home,
  type Warehouse,
} from '@/features/bonded/lib/bonded'
import { isElsewhere } from '@/features/claims/lib/machines'
import { TransitClient } from '@/features/transit'
import { counted, isMissing, officeOf, type Home as TransitHome, type Transit } from '@/features/transit/lib/transit'
import { regimesFor } from '@/shared/lib/regimes'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())

const warehouse = (id: string, w: Partial<Warehouse> = {}): Warehouse => ({
  ...{ id, name: `Store ${id}`, kind: 'PUBLIC', run_by: 'Port company', address: null, customs_office: 'EGALY' },
  ...{ licence_no: `BL-${id}`, licence_until: '2027-12-31', guarantee_id: null, guarantee_no: null },
  ...{ guarantee_until: null, note: null, ended_on: null, ended_why: null, papers: [], ...w },
})
const goods = (id: number, g: Partial<Goods> = {}): Goods => ({
  ...{ id, file_id: `f${id}`, shipment: `EZN-FIN-${id}`, description: `Steel ${id}`, item_code: 'STEEL' },
  ...{ hs_code: '720851', marks: null, uom: 'KG', quantity: 100, held: 70, on_the_way: 0, released: true },
  ...{ last_day: '2027-01-15', warehouse_id: 'w1', spot: 'A-1', since: '2026-12-01', from: null, stays: [], ...g },
})
const line = (id: number, n: Partial<CountLine> = {}): CountLine => ({
  ...{ id, lot_id: 1, shipment: 'EZN-FIN-1', item_code: 'STEEL', description: 'Steel 1', uom: 'KG', book: 70 },
  ...{ found: 69, reason: 'Broken', decision: null, decision_ref: null, decided_on: null, ...n },
})
const count = (c: Partial<Count> = {}): Count => ({
  ...{ id: 'c1', warehouse_id: 'w1', warehouse: 'Store w1', counted_on: '2027-01-20', note: null },
  ...{ closed_at: null, by: 'Mona', papers: [], lines: [line(1, { found: null, reason: null })], ...c },
})
const home = (h: Partial<Home> = {}): Home => ({
  ...{ organization: 'o1', on: true, may: true, may_decide: true, today: '2027-02-01', units: ['KG', 'PCE'] },
  ...{ warehouses: [warehouse('w1'), warehouse('w2')], guarantees: [], goods: [goods(1)], counts: [], ...h },
})

describe('the rules of a bonded warehouse', () => {
  it('asks for the paper of customs only when the goods change the warehouse', () => {
    const g = goods(1)
    const paper = placeFields(g, home()).find(f => f.key === 'paper_no')
    const form = placeForm(g, home())
    expect(isTransfer(g, form)).toBe(false)
    expect(paper?.when?.(form)).toBe(false)
    expect(paper?.when?.({ ...form, warehouse_id: 'w2' })).toBe(true)
  })
  it('proposes the only warehouse in use, and none of several', () => {
    const fresh = goods(1, { warehouse_id: null, spot: null })
    const one = home({ warehouses: [warehouse('w1'), warehouse('w2', { ended_on: '2026-01-01' })] })
    expect(placeForm(fresh, one).warehouse_id).toBe('w1')
    expect(placeForm(fresh, home()).warehouse_id).toBe('')
    expect(isTransfer(fresh, { warehouse_id: 'w1' })).toBe(false)
  })
  it('lets goods wait for a place only when customs released them and something is left', () => {
    const none = { warehouse_id: null }
    const list = [goods(1, none), goods(2, { ...none, released: false }), goods(3, { ...none, held: 0 }), goods(4)]
    expect(waiting(home({ goods: list })).map(g => g.id)).toEqual([1])
    expect(inOrder(list).map(g => g.id)).toEqual([1, 2, 4, 3])
  })
  it('offers the decisions that fit missing goods and goods nobody declared', () => {
    const choices = (n: CountLine) => decideFields(n)[0]?.options?.map(o => o.value)
    expect(choices(line(1))).toEqual(['DUTY', 'ACCEPTED'])
    expect(choices(line(1, { found: 75 }))).toEqual(['ENTERED', 'SENT_AWAY', 'ACCEPTED'])
    expect([gapOf(0.3, 0.1), gapOf(null, '2'), gapOf(5, '')]).toEqual([-0.2, 2, null])
  })
  it('sends the sheet with the goods that are not in the books', () => {
    const sheet = sheetOf(
      count({ lines: [line(1), line(2, { lot_id: null, book: 0, found: 4, description: 'Pipes' })] }),
    )
    expect(sheetToSave(sheet, 'CLOSE')).toEqual({
      ...{ id: 'c1', action: 'CLOSE', lines: [{ id: 1, found: '69', reason: 'Broken' }] },
      extra: [{ description: 'Pipes', uom: 'KG', found: '4', reason: 'Broken' }],
    })
  })
  it('drops the reason when the last day of a warehouse is taken out', () => {
    expect(warehouseToSave({ ended_on: '', ended_why: 'Sold' }).ended_why).toBe('')
    expect(warehouseToSave({ ended_on: '2027-01-01', ended_why: 'Sold' }).ended_why).toBe('Sold')
  })
  it('hides the regime of a module that is off', () => {
    const codes = (off: string[]) => regimesFor('ICD', off).map(r => r.code)
    expect(codes([])).toContain('BWH')
    expect(codes(['BWH', 'FNL'])).not.toContain('BWH')
    expect(codes(['BWH', 'FNL'])).toContain('FNL')
  })
  it('sees a machine that is not where customs approved it', () => {
    expect(isElsewhere({ place: 'Site 2', allowed_place: 'Site 1' })).toBe(true)
    expect(isElsewhere({ place: 'site 1 ', allowed_place: 'Site 1' })).toBe(false)
    expect(isElsewhere({ place: null, allowed_place: 'Site 1' })).toBe(false)
  })
})

describe('the page of bonded warehouses', () => {
  const open = async (h: Home) => {
    const server = fakeDb({
      ...{ 'rpc.fn_bwh_home': h, 'rpc.fn_bwh_place': 1, 'rpc.fn_bwh_save': 'w3', 'rpc.fn_bwh_count': 'c1' },
    })
    client.db = server.db
    page = await partOf(BondedClient, {})
    return (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: object }).p
  }
  it('moves goods inside the warehouse', async () => {
    const sent = await open(home({ goods: [goods(1), goods(2, { warehouse_id: null, spot: null })] }))
    expect(page.text()).toContain('Goods that have no place yet: 1')
    await page.press('MOVE')
    await page.fill('PLACE IN THE WAREHOUSE', 'B-7')
    await page.press('SAVE')
    expect(sent('fn_bwh_place')).toMatchObject({ lot: '1', spot: 'B-7' })
  })
  it('enters what a count found, and closes it', async () => {
    const sent = await open(home({ counts: [count()] }))
    await page.press('COUNTS')
    await page.press('ENTER WHAT WAS FOUND')
    await page.type('69', 'input[aria-label="Found of Steel 1"]')
    await page.type('Broken cartons', 'input[aria-label="Reason"]')
    await page.press('CLOSE THE COUNT')
    expect(sent('fn_bwh_count')).toMatchObject({
      action: 'CLOSE',
      lines: [{ id: 1, found: '69', reason: 'Broken cartons' }],
    })
  })
  it('asks for the decision of customs about a difference', async () => {
    await open(home({ counts: [count({ closed_at: '2027-01-21', lines: [line(1)] })] }))
    await page.press('COUNTS')
    expect(page.text()).toContain('Differences without a decision: 1')
    await page.press('DECISION OF CUSTOMS')
    expect(page.text()).toContain('Duty and taxes paid for the missing goods')
  })
  it('shows warehouses without a button for those who only look', async () => {
    await open(home({ may: false, may_decide: false }))
    expect(page.button('MOVE')).toBeFalsy()
    await page.press('WAREHOUSES')
    expect(page.text()).toContain('BL-w1')
    expect(page.button('+ WAREHOUSE')).toBeFalsy()
  })
})

const transit = (t: Partial<Transit> = {}): Transit => ({
  ...{ file_id: 'f1', ref: 'EZN-FIN-9', route: 'TR03', state: 'ON_THE_WAY', left_on: '2027-01-01', arrived_on: null },
  ...{
    departs_on: '2027-01-01',
    expected_on: '2027-01-05',
    late: 3,
    origin_office: 'EGALY',
    origin_name: 'Alexandria',
  },
  ...{ destination_office: 'EGSUZ', destination_name: null, road: 'Desert road', closed: false, last_day: null },
  ...{ declarations: ['ICD-9'], vehicles: ['ABC 123'], guarantees: [], steps: [] },
  goods: [{ id: 1, description: 'Steel', item_code: null, uom: 'KG', quantity: 10, open: 10 }],
  units: [{ container_no: 'MSCU1001008', seal_no: 'S-1', size: null, driver: 'Omar' }],
  ...t,
})

describe('transit', () => {
  it('counts what is on the way and what is late', () => {
    const rows = [transit(), transit({ late: 0 }), transit({ state: 'ARRIVED', late: 4 })]
    expect(counted(rows)).toEqual({ way: 2, late: 1 })
    expect(isMissing(transit({ state: 'PREPARED' }))).toBe(false)
    expect([officeOf('EGALY', 'Alexandria'), officeOf(null, null)]).toEqual(['Alexandria · EGALY', '—'])
  })
  it('opens a late transit by itself and keeps what was done', async () => {
    const h: TransitHome = { on: true, may: true, today: '2027-01-08', transits: [transit()] }
    const server = fakeDb({ 'rpc.fn_trn_home': h, 'rpc.fn_trn_step': 1 })
    client.db = server.db
    page = await partOf(TransitClient, {})
    expect(page.text()).toContain('MSCU1001008 / S-1')
    await page.press('WRITE DOWN A STEP')
    await page.fill('WHAT THE ANSWER WAS', 'The truck waits at the scale')
    await page.press('SAVE')
    expect(server.last('rpc.fn_trn_step', 'call')).toMatchObject({
      p: { file: 'f1', happened_on: '2027-01-08', note: 'The truck waits at the scale' },
    })
  })
})
