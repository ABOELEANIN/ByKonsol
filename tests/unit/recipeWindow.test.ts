// @vitest-environment jsdom
// BILL OF MATERIAL: the window in which a recipe is made, changed, approved and looked into.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RecipeDrawer } from '@/features/items/components/RecipeDrawer'
import type { Meta } from '@/features/items/components/recipesShared'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const flash = vi.fn()
const onChanged = vi.fn()
const NO = { error: { message: 'Not allowed' } }
const LINE = {
  ...{ component_code: 'FLOUR', description: 'Flour', type_code: 'RM', kind: 'RAW', uom: 'KGM', qty: 2 },
  ...{ qty_basis: 'VARIABLE', losses: [{ loss_class: 'EVAPORATE', loss_pct: 5 }], alt_group: null, alt_priority: null },
}
const RECIPE = {
  ...{ item_code: 'CAKE', description: 'Cake', uom: 'PCE', base_qty: 10, alternative: 1, status: 'DRAFT', version: 3 },
  ...{ effective_from: '2026-12-01', effective_to: null, note: null, lines: [LINE] },
}
const open = async (id: number | null, recipe: unknown = RECIPE, can_write = true) => {
  server = fakeDb({ 'rpc.fn_recipe_get': recipe, 'rpc.fn_recipe_save': { recipe_id: 8 } })
  const meta = { can_write, organization_name: 'Home', loss_classes: ['EVAPORATE', 'REUSABLE'] } as Meta
  const props = { id, meta, supabase: server.db as unknown as Db, flash, tenant: 'o1', onChanged, onClose: vi.fn() }
  page = await partOf(RecipeDrawer, props)
}
const code = (n: number) => page.at.querySelectorAll<HTMLInputElement>('input[placeholder^="Code or words"]')[n]
const mark = (el?: Element | null) => {
  page.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
  el?.setAttribute('data-at', '')
}
const search = async (n: number, words: string) => {
  mark(code(n))
  await act(async () => code(n)?.focus())
  await page.type(words, '[data-at]')
  await act(async () => void (await vi.advanceTimersByTimeAsync(260)))
}
const away = async (n: number) => {
  await act(async () => code(n)?.blur())
  await act(async () => void (await vi.advanceTimersByTimeAsync(210)))
}
const take = (n: number) =>
  act(async () => {
    page.at.querySelectorAll('[role=option]')[n]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  })
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(async () => {
  await page.leave()
  vi.useRealTimers()
})

it('a recipe that could not be read is not shown as an empty one', async () => {
  await open(7, NO)
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  expect(page.text()).not.toContain('WHAT GOES INTO')
  expect(page.button('SAVE DRAFT')?.disabled).toBe(true)
  server.answers['rpc.fn_recipe_get'] = RECIPE
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('CAKE · v3')
  expect(code(0)?.value).toBe('FLOUR')
})

it('goods are found by words; words that were not picked do not stay', async () => {
  await open(7)
  server.answers['rpc.fn_bom_item_search'] = NO
  await search(0, 'sugar')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_bom_item_search'] = [{ item_code: 'SUGAR', kind: 'RAW', type_code: 'RM', base_uom: 'GRM' }]
  await search(0, 'sugars')
  expect(page.at.querySelectorAll('[role=option]')).toHaveLength(1)
  await away(0)
  expect(code(0)?.value).toBe('FLOUR')
  await search(0, 'sug')
  await take(0)
  await away(0)
  expect(code(0)?.value).toBe('SUGAR')
  expect(page.text()).toContain('GRM')
})

it('a new one: made goods only, then lines and losses, then it is saved', async () => {
  await open(null)
  const goods = { kind: 'FINISHED', type_code: 'FG', base_uom: 'PCE' }
  server.answers['rpc.fn_bom_item_search'] = [
    { ...goods, item_code: 'BOUGHT', is_manufacturable: false },
    { ...goods, item_code: 'BREAD', is_manufacturable: true },
  ]
  await search(0, 'br')
  expect(page.at.querySelectorAll('[role=option]')).toHaveLength(1)
  await take(0)
  mark(page.at.querySelector('tbody input[inputmode=decimal]'))
  await page.type('4', '[data-at]')
  await page.press('SAVE DRAFT')
  expect(flash).toHaveBeenLastCalledWith('Add at least one line', false)
  await search(1, 'br')
  await take(0)
  await page.press('+ ADD LINE')
  mark(page.at.querySelectorAll('tbody tr')[1]?.querySelector('input[inputmode=decimal]'))
  await page.type('9', '[data-at]')
  await page.press('SAVE DRAFT')
  expect(flash).toHaveBeenLastCalledWith('Pick the goods of every line that has a quantity', false)
  await act(async () => page.at.querySelectorAll<HTMLElement>('[title="Remove line"]')[1]?.click())
  await page.press('+ LOSS')
  await page.press('+ LOSS')
  expect(page.button('+ LOSS')).toBeUndefined()
  await act(async () => page.at.querySelector<HTMLElement>('[title="Remove"]')?.click())
  mark(page.at.querySelectorAll('tbody input[inputmode=decimal]')[1])
  await page.type('3', '[data-at]')
  await page.press('SAVE DRAFT')
  const sent = server.last('rpc.fn_recipe_save', 'call') as { p_recipe: { item_code: string; lines: object[] } }
  expect(sent.p_recipe.item_code).toBe('BREAD')
  expect(sent.p_recipe.lines).toEqual([
    expect.objectContaining({ qty: '4', losses: [{ loss_class: 'REUSABLE', loss_pct: '3' }] }),
  ])
  expect(onChanged).toHaveBeenLastCalledWith(8)
})

it('saves before it approves, and tells when it was only saved', async () => {
  await open(7)
  server.answers['rpc.fn_recipe_status'] = NO
  await page.press('APPROVE')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(onChanged).toHaveBeenLastCalledWith(8)
  server.answers['rpc.fn_recipe_status'] = null
  server.answers['rpc.fn_recipe_get'] = {
    ...RECIPE,
    status: 'APPROVED',
    approved_by: 'Mona',
    approved_at: '2026-12-24T08:00:00Z',
  }
  await page.press('APPROVE')
  expect(page.text()).toContain('Mona · 2026-12-24')
  expect(page.button('SAVE DRAFT')).toBeUndefined()
})

it('an approved one is not changed: a new version, or retired', async () => {
  await open(7, { ...RECIPE, status: 'APPROVED' })
  expect(code(0)).toBeUndefined()
  expect(page.text()).toContain('Evaporate')
  server.answers['rpc.fn_recipe_new_version'] = { recipe_id: 9 }
  await page.press('NEW VERSION')
  expect(onChanged).toHaveBeenLastCalledWith(9)
  await page.press('RETIRE')
  expect(server.last('rpc.fn_recipe_status', 'call')).toEqual({ p_tenant: 'o1', p_recipe_id: 7, p_action: 'RETIRE' })
  await page.leave()
  await open(7)
  await page.press('DELETE DRAFT')
  expect(onChanged).toHaveBeenLastCalledWith(null)
})

it('shows every level under it, and what to buy', async () => {
  await open(7, RECIPE, false)
  expect(page.text()).toContain('READ ONLY')
  server.answers['rpc.fn_bom_explode'] = NO
  await page.press('SHOW ALL LEVELS')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  const row = { ...LINE, item_code: 'FLOUR', depth: 1, qty: 2.10526 }
  server.answers['rpc.fn_bom_explode'] = { rows: [row], buy: [row] }
  await page.press('SHOW ALL LEVELS')
  expect(page.text()).toContain('└ FLOUR')
  expect(page.text()).toContain('Evaporate 5%')
  expect(page.text()).toContain('2.1053 KGM')
  // it was worked out for another quantity
  await page.fill('QTY TO MAKE', '20')
  expect(page.text()).not.toContain('2.1053 KGM')
})
