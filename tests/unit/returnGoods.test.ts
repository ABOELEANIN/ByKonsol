// @vitest-environment jsdom
// Returns on the mainland (docs/adr/0086): the first shipment, its goods, and what the page of a shipment says about them.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import GoodsCard from '@/features/shipments/components/detail/GoodsCard'
import { NewRequest } from '@/features/shipments/components/NewRequest'
import { ReturnRequest } from '@/features/shipments/components/returns/ReturnRequest'
import type { Goods } from '@/features/shipments/lib/goods'
import type { Warehouse } from '@/features/shipments/lib/next'
import { receiptForm } from '@/features/shipments/lib/receipt'
import { returnReady, returnSave, type FirstShipment, type ReturnLine } from '@/features/shipments/lib/returns'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown, push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: now.push }),
  usePathname: () => '/shipments/new',
}))

const line: ReturnLine = {
  ...{ id: 'l1', order: 'SO-1', line: 1, code: 'A', name: 'Pumps', uom: 'PCS' },
  ...{ had: 30, back: 9, left: 21 },
}
const first: FirstShipment = {
  ...{ id: 's1', ref: 'NIL-LOU-DOMT-0001', module: 'LOU', back: 'LIN', off: [], party: 'Customer A' },
  ...{ at: '2026-12-29T08:00:00Z', lines: null },
}
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown>) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const sent = (fn: string) => calls.last(`rpc.${fn}`, 'call') as Record<string, unknown>
beforeEach(() => {
  now.push.mockClear()
  document.body.replaceChildren()
})

it('a return needs a reason and a quantity that is left', () => {
  const form = { why: 'Broken', lines: { l1: '21' } }
  expect(returnReady([line], form)).toBe(true)
  expect(returnReady([line], { ...form, why: ' ' })).toBe(false)
  expect(returnReady([line], { ...form, lines: { l1: '' } })).toBe(false)
  expect(returnReady([line], { ...form, lines: { l1: '22' } })).toBe(false)
  expect(returnSave('s1', 'k', { ...form, lines: { l1: '3', l2: '' } }).lines).toEqual([{ line_id: 'l1', qty: '3' }])
})

it('the receipt of a return proposes the lots the goods left from', () => {
  const l = { id: 'l1', order: 'SO-1', line: 1, code: 'A', name: 'Pumps', uom: 'PCS', qty: 9, done: 9, damaged: 2 }
  const w = { paper: null, lines: [{ ...l, held: null, stocked: true, back: [{ lot: 'B-1', qty: 5 }] }] }
  expect(receiptForm(w as unknown as Warehouse).lines.l1).toEqual([
    { lot: 'B-1', qty: '5', damaged: '2' },
    { lot: '', qty: '4', damaged: '0' },
  ])
})

it('a person finds the first shipment, says what comes back and why', async () => {
  db({ 'rpc.fn_return_choices': { may: true, shipments: [first] }, 'rpc.fn_return_start': 's9' })
  const page = await partOf(ReturnRequest, {})
  expect(page.text()).toContain('A customer returns goods')
  await page.type(' pumps ', 'input')
  await act(async () => page.button('SEARCH')?.click())
  expect(sent('fn_return_choices')).toMatchObject({ p_q: 'pumps' })
  calls.answers['rpc.fn_return_choices'] = { may: true, shipments: [{ ...first, lines: [line] }] }
  await act(async () => [...page.at.querySelectorAll('button')].find(b => b.textContent === 'CHOOSE')?.click())
  expect(sent('fn_return_choices')).toMatchObject({ p_first: 's1' })
  await page.type('22', 'input[type=number]')
  expect(page.text()).toContain('Only 21 PCS can still come back')
  await page.press('ALL OF IT COMES BACK')
  expect(page.button('CREATE THE RETURN')?.disabled).toBe(true)
  await page.type('Wrong colour', 'textarea')
  await page.press('CREATE THE RETURN')
  const lines = [{ line_id: 'l1', qty: '21' }]
  expect(sent('fn_return_start').p).toMatchObject({ first: 's1', why: 'Wrong colour', lines })
  expect(now.push).toHaveBeenCalledWith('/shipments/s9')
  await page.press('ANOTHER SHIPMENT')
  expect(page.button('SEARCH')).toBeDefined()
})

it('goods of a vendor abroad go back over the customs border, and the page says what that means', async () => {
  const over: FirstShipment = { ...first, module: 'FIN', back: 'FOU', lines: [line] }
  db({ 'rpc.fn_return_choices': { may: true, shipments: [over] } })
  const page = await partOf(ReturnRequest, { first: 's1' })
  expect(page.text()).toContain('VENDOR')
  expect(page.text()).toContain('These goods cross the customs border')
  await page.leave()
  db({ 'rpc.fn_return_choices': { may: true, shipments: [{ ...over, off: ['FOU', 'REX'] }] } })
  const off = await partOf(ReturnRequest, { first: 's1' })
  expect(off.text()).toContain('FOU, REX is switched off for this organization')
})

it('says which module has to be switched on, and what cannot come back', async () => {
  const off = { ...first, off: ['LIN'], party: null }
  db({ 'rpc.fn_return_choices': { may: true, shipments: [off] } })
  const page = await partOf(ReturnRequest, {})
  expect(page.text()).toContain('LIN is switched off for this organization')
  expect(page.text()).toContain('Several customers')
  db({ 'rpc.fn_return_choices': { may: true, shipments: [{ ...off, lines: [line] }] } })
  const one = await partOf(ReturnRequest, { first: 's1' })
  await one.press('ALL OF IT COMES BACK')
  await one.type('Broken', 'textarea')
  expect(one.button('CREATE THE RETURN')?.disabled).toBe(true)
  db({ 'rpc.fn_return_choices': { may: true, shipments: [] } })
  expect((await partOf(ReturnRequest, { first: 's1' })).text()).toContain('cannot come back this way')
  expect((await partOf(ReturnRequest, {})).text()).toContain('NO SHIPMENT WITH GOODS')
  db({ 'rpc.fn_return_choices': { may: false, shipments: [] } })
  expect((await partOf(ReturnRequest, {})).text()).toContain('Sales takes goods of a customer back')
})

it('a new shipping request is for an order or for goods that come back', async () => {
  db({ 'rpc.fn_return_choices': { may: true, shipments: [first] } })
  const page = await partOf(NewRequest, { choices: null, start: { kind: 'SO', lines: [] } })
  await page.press('RETURN OF GOODS')
  await vi.waitFor(() => expect(page.button('RETURN OF GOODS')?.getAttribute('aria-pressed')).toBe('true'))
  await page.press('GOODS OF AN ORDER')
  expect(page.button('GOODS OF AN ORDER')?.getAttribute('aria-pressed')).toBe('true')
})

it('the first shipment and its return show each other, and the goods of a return stay as they are', async () => {
  db({})
  const goods = { kind: 'SO', left: false, started: true, incidents: 0, holds: [], lines: [] } as unknown as Goods
  const back = { id: 's9', ref: 'NIL-LIN-DOMT-0009', status: 'PENDING', why: 'Broken' }
  const of = await partOf(GoodsCard, {
    shipmentId: 's1',
    goods: { ...goods, return_of: null, returns: [back, { ...back, id: 's8', status: 'CANCELLED' }], can_return: true },
  })
  await of.unfold()
  expect(of.at.querySelector('a[href="/shipments/s9"]')?.textContent).toBe('NIL-LIN-DOMT-0009')
  expect(of.text()).toContain('CANCELLED RETURN')
  expect(of.at.querySelector('a[href="/shipments/new?return=s1"]')).not.toBeNull()
  const it = { id: 's1', ref: 'NIL-LOU-DOMT-0001', why: 'Broken' }
  const own = await partOf(GoodsCard, {
    shipmentId: 's9',
    goods: { ...goods, return_of: it, returns: [], can_return: false },
  })
  await own.unfold()
  expect(own.text()).toContain('RETURN OF')
  expect(own.button('+ ADD GOODS')).toBeUndefined()
})
