// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import type { LinkInfo } from '@/features/orders/components/OrderLinks'
import type { Order, Party } from '@/features/orders/lib/ordersShared'
import { useOrderActions } from '@/features/orders/hooks/useOrderActions'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

// What a person can do in the order lists (src/features/orders/hooks/useOrderActions.ts).
const flash = vi.fn()
const load = vi.fn()
const loadLinks = vi.fn()
const busy = vi.fn()
const NO = { error: { message: 'Not allowed' } }
const screen = async (answers: Record<string, unknown> = {}) => {
  const db = fakeDb(answers)
  const supabase: object = db.db
  const hook = await screenOf(() =>
    useOrderActions({ kind: 'PO', company: 'c1', supabase: supabase as Db, flash, load, loadLinks, setBusy: busy }),
  )
  return { ...hook, db }
}
const link = { id: 'k1', company: 'Delta' } as LinkInfo
const order = { id: 'o1', order_no: 'PO-1' } as Order
const party = { id: 'p1', name: 'Nile', country_code: 'EG' } as Party
beforeEach(() => void vi.clearAllMocks())

it('a link is removed, or rejected with a note, and the links are read again', async () => {
  const { now, does, db } = await screen()
  await does(h => h.unlink('k1'))
  expect(flash).toHaveBeenLastCalledWith('Link removed')
  await does(h => h.confirmReject()) // nothing is being rejected
  expect(loadLinks).toHaveBeenCalledTimes(1)
  await does(h => h.rejectLink(link))
  await does(h => h.setRejecting({ k: link, note: 'Other goods' }))
  await does(h => h.confirmReject())
  expect(db.calls.at(-1)?.value).toEqual({ p_link: 'k1', p_note: 'Other goods' })
  expect(flash).toHaveBeenLastCalledWith('Delta will see that the link was rejected')
  expect(now.is.rejecting).toBeNull()
  expect(loadLinks).toHaveBeenCalledTimes(2)
})

it('orders are cancelled and reopened, external organizations approved and rejected', async () => {
  const { does } = await screen()
  await does(h => h.cancelOrder(order, true))
  await does(h => h.cancelOrder(order, false))
  await does(h => h.decide(party, true))
  await does(h => h.decide(party, false))
  expect(flash.mock.calls.map(c => c[0])).toEqual(['PO-1 cancelled', 'PO-1 reopened', 'Nile approved', 'Nile rejected'])
  expect(load).toHaveBeenCalledTimes(4)
  expect(busy.mock.calls.map(c => c[0])).toEqual([true, false, true, false, true, false, true, false])
})

it('a tax ID is needed, sent with the country, and forgotten once it is verified', async () => {
  const { now, does, db } = await screen({ 'rpc.fn_verify_stakeholder': { merged: true } })
  await does(h => h.verifyParty(party))
  expect(flash).toHaveBeenLastCalledWith('Type the real tax ID', false)
  expect(db.calls).toHaveLength(0)
  await does(h => h.setVerify({ p1: { tax: '123', country: '' }, p2: { tax: '9', country: 'SA' } }))
  await does(h => h.verifyParty(party))
  expect(db.calls.at(-1)?.value).toMatchObject({ p_tax_id: '123', p_country: 'EG', p_company: 'c1' })
  expect(flash.mock.lastCall?.[0]).toMatch(/^Nile matched an existing external organization/)
  expect(now.is.verify).toEqual({ p2: { tax: '9', country: 'SA' } })
  await does(h => h.verifyParty({ ...party, id: 'p2', name: 'Red Sea' }))
  expect(load).toHaveBeenCalledTimes(2)
})

it('a refusal is shown, nothing is read again, and what was typed stays', async () => {
  const names = ['order_unlink', 'order_link_reject', 'set_order_cancelled', 'decide_stakeholder', 'verify_stakeholder']
  const { now, does } = await screen(Object.fromEntries(names.map(n => [`rpc.fn_${n}`, NO])))
  await does(h => h.setRejecting({ k: link, note: 'Other goods' }))
  await does(h => h.setVerify({ p1: { tax: '123', country: 'EG' } }))
  await does(h => h.unlink('k1'))
  await does(h => h.confirmReject())
  await does(h => h.cancelOrder(order, true))
  await does(h => h.decide(party, true))
  await does(h => h.verifyParty(party))
  expect(flash.mock.calls).toEqual(names.map(() => ['Not allowed', false]))
  expect(load).not.toHaveBeenCalled()
  expect(loadLinks).not.toHaveBeenCalled()
  expect(now.is.rejecting?.note).toBe('Other goods')
  expect(now.is.verify.p1.tax).toBe('123')
  expect(busy).toHaveBeenLastCalledWith(false)
})
