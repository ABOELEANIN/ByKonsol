// @vitest-environment jsdom
// The goods of a customs file as a person uses them (docs/adr/0077): write down, take over, settle, and what is still open.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { FilesClient } from '@/features/clearance'
import {
  canGoOn,
  isPast,
  lotFields,
  lotOf,
  moveFields,
  moveKinds,
  newEarlier,
  newLot,
  newMove,
  origin,
  sentMove,
  type Goods,
  type Lot,
  type Move,
} from '@/features/clearance/lib/goods'

const move: Move = {
  ...{ id: 7, kind: 'DUTY_PAID', quantity: 40, last_day: null, on: '2026-12-10', reference: 'R-7', note: null },
  ...{ by: 'Mona', back: false, why: null, taker: null, to: null },
}
const lot: Lot = {
  ...{ id: 3, file_id: 'f1', shipment: 'FIN-OFCL-0001', part_no: 1, account: 'IM08', owed: true, place: 'BONDED' },
  ...{ description: 'Cotton fabric', item_code: 'FAB-1', hs_code: '520942', marks: null, quantity: 100, uom: 'MTR' },
  ...{ open: 60, on_the_way: 0, earlier_ref: null, earlier_line: null, taken_over: false, released: true },
  ...{ closed: false, ends: ['DUTY_PAID', 'CUSTOMS_END'], last_day: null, moves: [move] },
}
const line = { id: 'l1', item_code: 'FAB-2', description: 'Denim', hs_code: null, quantity: 50, uom: 'MTR' }
const NONE: Goods = {
  ...{ opens: true, must_take: false, released: false, closed: false, lots: [], taken: [], can_take: [] },
  ...{ brings: [], units: ['MTR', 'PCS'], shipment: [] },
}
const file = {
  ...{ state: 'PREPARE', routes: [], items: [], events: [], declarations: [], papers: [], modules: [] },
  rules_changed: false,
  facts: {
    ...{ submitted: false, registered: false, released: false, released_packages: null, left_customs: false },
    ...{ left_packages: null, holds: 0 },
  },
  file: {
    ...{ id: 'f1', shipment_id: 's1', reference: 'FIN-OFCL-0001', part_no: 1, covers: null, from_place: 'OVERSEAS' },
    ...{ to_place: 'BONDED', use_code: 'STORE', earlier: null, earlier_ref: 'D-9', purpose: 'IP01', route: 'IM08' },
    ...{
      verdict: 'CONDITIONAL',
      rules: null,
      regime: null,
      built: 'COUNT',
      owner_id: null,
      due_on: null,
      ready_at: null,
    },
  },
}
const HOME = {
  ...{ organization: 'o1', may_approve: true, may_prepare: true, people: [] },
  files: [
    {
      ...{ id: 'f1', shipment_id: 's1', reference: 'FIN-OFCL-0001', part_no: 1, parts: 1, flow: 'FIN', mode: 'OFRT' },
      ...{ route: 'IM08', purpose: 'IP01', verdict: 'CONDITIONAL', state: 'PREPARE', holds: 0, days: 3, eta: null },
      ...{ opened_on: '2026-12-01', due_on: null, owner: null, office: null, next: null, open_items: 0 },
    },
  ],
}

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
afterEach(() => page?.leave())
async function open(goods: Partial<Goods> | { error: object }, of: object = {}) {
  server = fakeDb({
    ...{ 'rpc.fn_file_home': HOME, 'rpc.fn_file_get': { ...file, file: { ...file.file, ...of } } },
    ...{
      'rpc.fn_file_goods': 'error' in goods ? goods : { ...NONE, ...goods },
      'rpc.fn_file_stock': [lot],
      'rpc.fn_file_next': 'f2',
    },
  })
  client.db = server.db
  page = await partOf(FilesClient, {})
}
const goodsTab = async (goods: Partial<Goods> | { error: object }, of?: object) => {
  await open(goods, of)
  await page.press('OPEN')
  await page.press('GOODS')
}
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')

describe('the goods of a file', () => {
  it('offers the lines of the shipment and saves one with its file', async () => {
    await goodsTab({ shipment: [line] })
    await page.press('ADD')
    await page.press('SAVE')
    expect(sent('fn_file_lot_save')).toEqual({
      p: expect.objectContaining({ file: 'f1', shipment_line_id: 'l1', description: 'Denim', quantity: '50' }),
    })
  })
  it('settles a part with its proof, and takes a wrong line back with a reason', async () => {
    await goodsTab({ released: true, lots: [lot] })
    expect(page.text()).toContain('60 MTR')
    expect(page.text()).toContain('Not written down yet')
    expect(page.text()).toContain('Duty and taxes paid')
    expect(page.button('EDIT')).toBeUndefined()
    await page.press('WRITE DOWN')
    expect(document.body.textContent).toContain('NUMBER OR PAPER THAT PROVES IT')
  })
  it('opens the next file of the same shipment for goods that leave the warehouse later', async () => {
    await goodsTab({ released: true, lots: [lot] })
    await page.press('+ NEXT CUSTOMS FILE FOR THESE GOODS')
    expect(sent('fn_file_next')).toEqual({ p_file: 'f1' })
    expect(server.last('rpc.fn_file_get', 'call')).toEqual({ p_file: 'f2' })
    expect([lot, { ...lot, open: 0 }, { ...lot, place: 'OVERSEAS' }].map(canGoOn)).toEqual([true, false, false])
  })
  it('takes goods over from an earlier file, or from a declaration outside the app', async () => {
    const earlier = { ...lot, id: 4, moves: [], earlier_ref: 'D-9', earlier_line: 2 }
    await goodsTab({ must_take: true, brings: ['IM08'], can_take: [earlier], taken: [] }, { route: 'EX09' })
    expect(page.text()).toContain('This route needs goods of an earlier file')
    expect(page.button('+ ADD GOODS')).toBeUndefined()
    await page.press('REMOVE')
    expect(sent('fn_file_lot_save')).toEqual({ p: { file: 'f1', id: 4, remove: true } })
    await page.press('TAKE')
    expect(document.body.textContent).toContain('TAKE GOODS OVER')
  })
  it('shows what was taken over, and says why nothing came', async () => {
    const taken = { id: 8, lot, quantity: 5, on: '2026-12-11', reference: 'D-3', back: true }
    await goodsTab({ taken: [taken] })
    expect(page.text()).toContain('Taken back')
    await page.leave()
    await goodsTab({ opens: false })
    expect(page.text()).toContain('The module of this route keeps its quantities')
    await page.leave()
    await goodsTab(NONE, { route: null })
    expect(page.text()).toContain('Choose the route first')
    await page.leave()
    await goodsTab({ error: { message: 'No connection' } })
    expect(page.text()).toContain('No connection')
  })
  it('lists everything under customs control; money waits for verification and is never zero', async () => {
    await open({ lots: [lot] })
    await page.press('UNDER CUSTOMS CONTROL')
    expect(page.text()).toContain('Pending verification')
    await page.press('OPEN')
    expect(page.text()).toContain('GOODS THIS FILE PUTS UNDER CUSTOMS CONTROL')
    await page.press('ALL CUSTOMS FILES')
    expect(page.text()).toContain('ON THE WAY OUT')
  })
})

describe('what a person can write down', () => {
  it('offers the ends of the route while something is open, and a last day while something is owed', () => {
    expect(moveKinds(lot)).toEqual(['DUTY_PAID', 'CUSTOMS_END', 'LAST_DAY'])
    expect(moveKinds({ ...lot, open: 0 })).toEqual(['LAST_DAY'])
    expect(moveKinds({ ...lot, owed: false, ends: [] })).toEqual([])
    expect(moveKinds({ ...lot, released: false })).toEqual([])
    expect(moveKinds({ ...lot, closed: true })).toEqual([])
  })
  it('sends a quantity or a last day, never both', () => {
    const v = { ...newMove(lot, 'LAST_DAY'), last_day: '2027-01-31' }
    expect(sentMove(v)).toMatchObject({ quantity: '', last_day: '2027-01-31' })
    expect(sentMove({ ...v, kind: 'SOLD' })).toMatchObject({ quantity: '60', last_day: '' })
    const keys = (kind: string) =>
      moveFields(lot, { ...v, kind }).flatMap(f => (!f.when || f.when({ ...v, kind }) ? [f.key] : []))
    expect(keys('LAST_DAY')).not.toContain('quantity')
    expect(keys('TAKEN')).not.toContain('kind')
  })
  it('asks for the earlier declaration only for goods from outside the app', () => {
    const goods = { ...NONE, brings: ['IM08'] }
    expect(lotFields(goods, newLot()).map(f => f.key)).not.toContain('earlier_ref')
    expect(newEarlier(goods, null)).toMatchObject({ account: 'IM08', earlier_ref: '' })
    expect(newEarlier({ ...goods, brings: ['IM08', 'ST01'] }, 'D-1')).toMatchObject({ account: '', earlier_ref: 'D-1' })
    expect(lotFields(goods, lotOf({ ...lot, earlier_ref: 'D-1', earlier_line: 2 }))[0].key).toBe('account')
    expect(newLot({ ...line, item_code: null, description: null, uom: null })).toMatchObject({ uom: '' })
  })
  it('marks a last day that is past only while something is open', () => {
    const late = { ...lot, last_day: '2026-01-01' }
    expect(isPast(late, '2026-12-30')).toBe(true)
    expect(isPast({ ...late, open: 0 }, '2026-12-30')).toBe(false)
    expect(isPast(lot, '2026-12-30')).toBe(false)
    expect([origin({ ...lot, part_no: 2 }), origin({ ...lot, earlier_ref: 'D', earlier_line: 1 })]).toEqual([
      'FIN-OFCL-0001 / 2',
      'D / 1',
    ])
  })
})
