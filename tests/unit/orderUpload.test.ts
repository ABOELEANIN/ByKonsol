// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { useOrderImport } from '@/features/orders/hooks/useOrderImport'
import type { ParsedOrder } from '@/features/orders/lib/ordersExcel'
import type { ApplyResult } from '@/features/orders/lib/ordersMapping'
import type { Party } from '@/features/orders/lib/ordersShared'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const order = (n: number, more: Partial<ParsedOrder> = {}): ParsedOrder => ({
  row: n,
  order_no: `PO-${n}`,
  order_date: '2026-12-23',
  incoterm: '',
  currency: 'USD',
  stakeholder: { name: 'Delta Mills', tax_id: '', country: '' },
  lines: [
    {
      line_no: 1,
      item_code: 'FLOUR',
      description_ar: '',
      description_en: 'Flour',
      uom: 'KG',
      qty: 1,
      hs_code: '',
      unit_price: 2,
    },
  ],
  problems: [],
  ...more,
})
const parties = [{ id: 'delta', name: 'Delta Mills', tax_id: '', active: true, approval: 'approved' } as Party]
const numbers = (c: Call) => (c.value as { p_orders: { order_no: string }[] }).p_orders.map(o => o.order_no)

async function upload(answers: Record<string, unknown>, orders: ParsedOrder[]) {
  const { db, calls } = fakeDb(answers)
  const flash = vi.fn()
  const load = vi.fn(async () => {})
  const setBusy = vi.fn()
  const screen = await screenOf(() =>
    useOrderImport({
      ...{ supabase: db as unknown as Db, kind: 'PO', company: 'nile', flash, load, setBusy, bulk: true },
      ...{ parties, incoterms: [], uoms: [{ code: 'KG', name: 'Kilogram' }] },
    }),
  )
  await screen.does(h => h.mapperDone({ orders } as ApplyResult))
  return { ...screen, calls: () => calls.filter(c => c.on === 'rpc.fn_save_orders'), flash, load, setBusy }
}

describe('saving an upload of orders', () => {
  it('one refused order does not hold back the others of its batch', async () => {
    const save = (c: Call) =>
      numbers(c).includes('PO-107')
        ? { error: { message: 'PO-107: this order is closed' } }
        : { saved: numbers(c), skipped: [] }
    const s = await upload(
      { 'rpc.fn_save_orders': save },
      Array.from({ length: 150 }, (_, i) => order(i + 1)),
    )
    await s.does(h => h.importPreview())
    // a hundred together, the fifty of the second batch refused, then each of them on its own
    expect(s.calls().map(c => numbers(c).length)).toEqual([100, 50, ...Array(50).fill(1)])
    expect(s.flash).toHaveBeenCalledWith(expect.stringMatching(/^149 orders imported · 1 failed/), false)
    expect(s.now.is.preview?.failures).toEqual(['PO-107: this order is closed'])
    expect(s.load).toHaveBeenCalledOnce()
    expect(s.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('sends only what is ready, for the organization of the screen, and says what was already there', async () => {
    const s = await upload({ 'rpc.fn_save_orders': { saved: ['PO-1'], skipped: ['PO-3'] } }, [
      order(1),
      order(2, { order_date: 'soon' }),
      order(3),
    ])
    await s.does(h => h.importPreview())
    expect(s.calls()).toHaveLength(1)
    expect(s.calls()[0].value).toMatchObject({
      ...{ p_kind: 'PO', p_company: 'nile' },
      p_orders: [
        { order_no: 'PO-1', stakeholder_id: 'delta', on_existing: 'skip' },
        { order_no: 'PO-3', stakeholder_id: 'delta', on_existing: 'skip' },
      ],
    })
    expect(s.flash).toHaveBeenCalledWith('1 order imported · 1 already in the portal skipped', true)
    expect(s.now.is.preview).toBeNull()
  })

  it('sends nothing while every order has a problem, and checks an order again when it is corrected', async () => {
    const s = await upload({ 'rpc.fn_save_orders': { saved: ['PO-1'], skipped: [] } }, [order(1, { order_date: '' })])
    await s.does(h => h.importPreview())
    expect(s.calls()).toHaveLength(0)
    await s.does(h => h.editPreview(1, { order_date: '2026-12-24' }))
    await s.does(h => h.setOnExisting('update'))
    await s.does(h => h.importPreview())
    expect(s.calls()[0].value).toMatchObject({ p_orders: [{ order_date: '2026-12-24', on_existing: 'update' }] })
  })
})
