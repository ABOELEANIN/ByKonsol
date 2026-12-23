// @vitest-environment jsdom
// Sales prices of goods: price lists, prices per customer and quantity, and what happens when the database refuses.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { PricesTab } from '@/features/items/components/setup/PricesTab'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

vi.mock('next/navigation', () => ({ usePathname: () => '/items' }))

let server: ReturnType<typeof fakeDb>
const [flash, reloadMeta] = [vi.fn(), vi.fn()]
const list = {
  code: 'RETAIL',
  name: 'Shops',
  currency: 'EGP',
  prices: 1,
  is_default: true,
  incl_tax: true,
  active: true,
}
const price = {
  ...{ id: 'p1', item_code: 'G1', item_name: 'Box', partner_uid: 'o1', partner_name: 'Delta', min_qty: 5, price: 20 },
  ...{ per_qty: 1, uom: 'PCE', from: '2026-01-01', to: null },
}
beforeEach(() => {
  server = fakeDb({ 'rpc.fn_itemx_prices': [price] })
  flash.mockReset()
  reloadMeta.mockReset()
})
const waits = () => act(async () => void (await new Promise(done => setTimeout(done, 300))))
const opened = async (more = {}) => {
  const meta = {
    can_write: true,
    currencies: ['EGP', 'USD'],
    price_lists: [list, { ...list, code: 'OLD', active: false }],
  }
  const given = { meta: { ...meta, ...more }, supabase: server.db, tenant: null, flash, reloadMeta }
  const part = await partOf(PricesTab, given as unknown as Parameters<typeof PricesTab>[0])
  await waits()
  await part.unfold()
  return part
}
type Part = Awaited<ReturnType<typeof opened>>
const clicks = (part: Part, text: string) =>
  act(async () =>
    [...part.at.querySelectorAll<HTMLElement>('tbody tr,button,[role=button]')]
      .find(x => x.textContent?.includes(text))
      ?.click(),
  )
const boxes = (part: Part) => [...part.at.querySelectorAll<HTMLInputElement>('[role=dialog] input')]

it('a new price list: its code is written in capitals, a refusal keeps the window open', async () => {
  const part = await opened()
  await part.press('+ NEW PRICE LIST')
  await part.type('whole sale', '[role=dialog] input[placeholder="e.g. WHOLESALE"]')
  await part.type('Big shops', '[role=dialog] input:not([placeholder])')
  await part.type('USD', '[role=dialog] select')
  for (const tick of ['PRICES INCLUDE TAX', 'DEFAULT PRICE LIST', 'ACTIVE']) await part.press(tick)
  server.answers['rpc.fn_itemx_price_list_save'] = { error: { message: 'Not allowed' } }
  await part.press('SAVE')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(boxes(part)).not.toHaveLength(0)
  delete server.answers['rpc.fn_itemx_price_list_save']
  await part.press('SAVE')
  expect(server.last('rpc.fn_itemx_price_list_save', 'call')).toMatchObject({
    p_is_new: true,
    p_pl: { name: 'Big shops', currency: 'USD', incl_tax: true, is_default: true, active: false },
  })
  expect(boxes(part)).toHaveLength(0)
  expect(reloadMeta).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a price is changed for one customer, then for all, and removed', async () => {
  const part = await opened()
  expect(part.text()).toContain('Delta')
  await clicks(part, 'G1')
  const [, , each, per, least, from, to] = boxes(part)
  expect([each.value, per.value, least.value, from.value, to.value]).toEqual(['20', '1', '5', '2026-01-01', ''])
  for (const [box, value] of [
    [each, '21'],
    [per, '10'],
    [least, '7'],
    [from, '2026-02-01'],
    [to, '2026-12-31'],
  ] as const) {
    box.id = 'now'
    await part.type(value, '#now')
    box.id = ''
  }
  await part.press('CLEAR')
  await part.press('SAVE')
  expect(server.last('rpc.fn_itemx_price_save', 'call')).toMatchObject({
    p_price: {
      ...{ id: 'p1', list: 'RETAIL', item_code: 'G1', partner_uid: '', price: '21', per_qty: '10', min_qty: '7' },
      ...{ from: '2026-02-01', to: '2026-12-31' },
    },
  })
  await clicks(part, 'G1')
  await part.press('REMOVE')
  expect(server.last('rpc.fn_itemx_price_remove', 'call')).toEqual({ p_tenant: null, p_id: 'p1' })
  await part.leave()
})

it('a price for a good and a customer found by their names; a search that fails says so', async () => {
  const part = await opened()
  await part.press('+ ADD PRICE')
  expect(part.button('SAVE')?.disabled).toBe(true)
  server.answers['rpc.fn_itemx_item_search'] = { error: { message: 'Not allowed' } }
  await part.type('bo', '[role=dialog] input')
  await waits()
  expect(part.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
  server.answers['rpc.fn_itemx_item_search'] = [{ code: 'G2', name: 'Bottle' }]
  await part.type('bot', '[role=dialog] input')
  await waits()
  expect(part.at.querySelector('[role=alert]')).toBeNull()
  await clicks(part, 'Bottle')
  server.answers['rpc.fn_itemx_partner_search'] = [{ uid: 'o2', name: 'Sigma' }]
  await part.type('sig', '[placeholder="All customers"]')
  await waits()
  await clicks(part, 'Sigma')
  await part.type('3', '[role=dialog] input[type=number]')
  await part.press('SAVE')
  expect(server.last('rpc.fn_itemx_price_save', 'call')).toMatchObject({
    p_price: { id: null, list: 'RETAIL', item_code: 'G2', partner_uid: 'o2', price: '3' },
  })
  await part.leave()
})

it('looks for prices in another list; a reader changes nothing; a read that failed is told', async () => {
  const part = await opened()
  await clicks(part, 'OLD')
  await part.type('box', '[placeholder="Search goods/service…"]')
  await waits()
  expect(server.last('rpc.fn_itemx_prices', 'call')).toMatchObject({ p_list: 'OLD', p_q: 'box' })
  server.answers['rpc.fn_itemx_prices'] = { error: { message: 'Not allowed' } }
  await part.type('bo', '[placeholder="Search goods/service…"]')
  await waits()
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  await part.leave()
  const reader = await opened({ can_write: false })
  expect(reader.button('+ ADD PRICE')).toBeUndefined()
  expect(reader.text()).not.toContain('EDIT')
  await reader.leave()
  const empty = await opened({ price_lists: [] })
  expect(empty.text()).toContain('NO PRICE LISTS YET')
  await empty.leave()
})
