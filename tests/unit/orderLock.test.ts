// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { useOrderLock } from '@/features/orders/hooks/useOrderLock'
import { selectQuotation } from '@/features/shipments/data/quotations'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const MINUTE = 60_000

describe('one person at a time edits an order', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  async function editor(answers: Record<string, unknown> = {}, editable = true) {
    const { db, calls } = fakeDb({
      'rpc.fn_order_edit_open': { token: 'mine' },
      'rpc.fn_order_edit_keep': true,
      ...answers,
    })
    const screen = await screenOf(() => useOrderLock(db as unknown as Db, 'PO', 'nile', editable))
    const asked = (name: string) => calls.filter(c => c.on === `rpc.${name}`)
    const wait = (ms: number) => screen.does(() => vi.advanceTimersByTimeAsync(ms))
    return { ...screen, asked, wait }
  }

  it('names the person who has the order open, and holds nothing', async () => {
    const e = await editor({ 'rpc.fn_order_edit_open': { name: 'Mona' } })
    expect(await e.does(h => h.open('o1'))).toEqual({ heldBy: 'Mona' })
    await e.does(h => h.close())
    expect(e.asked('fn_order_edit_close')).toHaveLength(0)
  })

  it('keeps the order while somebody works, and lets it go after 15 minutes without a key or a click', async () => {
    const e = await editor()
    await e.does(h => h.open('o1'))
    await e.wait(14 * MINUTE)
    expect(e.asked('fn_order_edit_keep')).toHaveLength(28)
    window.dispatchEvent(new Event('keydown'))
    await e.wait(14 * MINUTE)
    expect(e.asked('fn_order_edit_keep')).toHaveLength(56)
    await e.wait(60 * MINUTE)
    expect(e.asked('fn_order_edit_keep').length).toBeLessThan(60)
  })

  it('tells a person who comes back late that another one has the order now', async () => {
    let still = true
    const e = await editor({ 'rpc.fn_order_edit_keep': () => still })
    await e.does(h => h.open('o1'))
    await e.wait(20 * MINUTE)
    expect(e.now.is.lost).toBe(false)
    still = false
    await e.does(() => window.dispatchEvent(new Event('pointerdown')))
    expect(e.now.is.lost).toBe(true)
    expect(await e.does(h => h.keep())).toBe(false)
  })

  it('does not call the order lost because the connection is', async () => {
    const e = await editor({ 'rpc.fn_order_edit_keep': { error: { message: 'Failed to fetch' } } })
    await e.does(h => h.open('o1'))
    expect(await e.does(h => h.keep())).toBe(true)
    expect(e.now.is.lost).toBe(false)
  })

  it('gives the order back when the page is left, with its own token', async () => {
    const e = await editor()
    await e.does(h => h.open('o1'))
    await e.leave()
    expect(e.asked('fn_order_edit_close').map((c: Call) => c.value)).toEqual([{ p_id: 'o1', p_token: 'mine' }])
  })

  it('asks nobody who edits when the person may not edit at all', async () => {
    const e = await editor({}, false)
    await e.wait(5 * MINUTE)
    expect(e.asked('fn_order_editors')).toHaveLength(0)
  })
})

describe('the choice of a quotation', () => {
  const choose = async (answer: (c: Call) => unknown) => {
    const { db, calls } = fakeDb({ 'quotations.update': answer })
    return { result: await selectQuotation(db as unknown as Db, 'ship', 'q2'), calls }
  }
  it('takes the choice away from the other quotations of this shipment only', async () => {
    const { calls } = await choose(() => [{ id: 'q2' }])
    expect(calls.map(c => [c.value, c.filters])).toEqual([
      [{ status: 'SELECTED' }, [['eq', 'id', 'q2']]],
      [
        { status: 'NOT_SELECTED' },
        [
          ['eq', 'shipment_id', 'ship'],
          ['is', 'tender_id', null],
          ['neq', 'id', 'q2'],
        ],
      ],
    ])
  })
  it('leaves the choice made before when the new one is refused', async () => {
    expect((await choose(() => ({ error: { message: 'no' } }))).calls).toHaveLength(1)
    expect((await choose(() => [])).calls).toHaveLength(1)
  })
})
