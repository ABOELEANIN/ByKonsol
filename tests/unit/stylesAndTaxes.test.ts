// @vitest-environment jsdom
// Goods & Services setup: a style with its sizes, the recipe quantities by size, tax codes and accounts.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Any, P } from '@/features/items/components/setup/shared'
import { TaxTab } from '@/features/items/components/setup/TaxTab'
import { SizeQtySection } from '@/features/items/components/setup/variants/SizeQty'
import { useStyle } from '@/features/items/components/setup/variants/useStyle'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
const reloadMeta = vi.fn()
let server: ReturnType<typeof fakeDb>
let shown: { leave: () => Promise<unknown> }
beforeEach(() => {
  server = fakeDb({
    'rpc.fn_itemx_get': { axes: [{ axis: 'SIZE', scale: 'EU', label: 'Size', values: [40, 41] }] },
    'rpc.fn_itemx_packs': { variants: [{ item_code: 'TEE-40' }] },
    'rpc.fn_recipe_list': { recipes: [{ item_code: 'TEE', status: 'DRAFT', recipe_id: 7 }] },
    'rpc.fn_itemx_axes_save': {},
    'rpc.fn_itemx_generate_variants': { created: 2 },
    'rpc.fn_itemx_template_set': {},
  })
  flash.mockClear()
  reloadMeta.mockClear()
})
afterEach(() => shown.leave())
const db = () => server.db as unknown as Db
const kept = async <T>(opened: Promise<T & typeof shown>) => {
  const s = await opened
  shown = s
  return s
}
const called = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown> | undefined

const style = async () => {
  const s = await kept(screenOf(() => useStyle({ supabase: db(), tenant: 'c1', flash })))
  await s.does(h => h.setStyle('TEE'))
  return s
}

it('a style is read with its axes, variants and recipe, and another one starts empty', async () => {
  const s = await style()
  expect(s.now.is.axes).toEqual([{ axis: 'SIZE', scale: 'EU', label: 'Size', values: ['40', '41'] }])
  expect(s.now.is.now).toMatchObject({ recipeId: 7, packs: { variants: [{ item_code: 'TEE-40' }], packs: [] } })
  await s.does(h => h.setStyle(''))
  expect([s.now.is.now, s.now.is.axes]).toEqual([null, []])
})

it('recipes that cannot be read do not look like a style without a recipe', async () => {
  server.answers['rpc.fn_recipe_list'] = NO
  const s = await style()
  expect(s.now.is.now).toBeNull()
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
})

it('a size ticked while the style is read again stays, until it is saved', async () => {
  const s = await style()
  const sizes = () => s.now.is.axes.map(a => a.values)
  await s.does(h => h.setAxes(list => list.map(a => ({ ...a, values: ['40', '41', '42'] }))))
  await s.does(h => h.reload())
  expect(sizes()).toEqual([['40', '41', '42']])
  await s.does(h => h.save())
  expect(sizes()).toEqual([['40', '41']]) // what the server answers after the saving
})

it('variants are made of the sizes on the screen: a change is saved first, and only then', async () => {
  const s = await style()
  await s.does(h => h.createVariants())
  expect(called('fn_itemx_axes_save')).toBeUndefined()
  expect(flash).toHaveBeenLastCalledWith('2 variants created')
  await s.does(h => h.setAxes([{ axis: 'SIZE', scale: 'EU', label: '', values: ['42'] }]))
  await s.does(h => h.createVariants())
  expect(called('fn_itemx_axes_save')).toMatchObject({ p_item: 'TEE', p_axes: [{ label: 'SIZE', values: ['42'] }] })
  server.answers['rpc.fn_itemx_axes_save'] = NO
  const before = server.calls.filter(c => c.on.includes('generate')).length
  await s.does(h => h.setAxes([{ axis: 'SIZE', scale: 'EU', label: '', values: ['43'] }]))
  await s.does(h => h.createVariants())
  expect(server.calls.filter(c => c.on.includes('generate'))).toHaveLength(before)
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  await s.does(h => h.save())
  expect(flash).not.toHaveBeenCalledWith('Sizes and colours saved')
  await s.does(h => h.makeStyle())
  expect(flash).toHaveBeenLastCalledWith('This is now a style')
})

const RECIPE = {
  status: 'DRAFT',
  axes: [{ axis: 'SIZE', values: [40, 41] }],
  lines: [{ line_no: 1, component: 'FABRIC', name: 'Cotton', qty: 2, uom: 'M', axis: 'SIZE', by: { 40: 3 } }],
}
const section = async (recipeId: number | null, meta = { can_write: true }) => {
  const props = { recipeId, version: 1, style: 'TEE', meta: meta as Any, supabase: db(), tenant: 'c1', flash }
  const page = await kept(partOf(SizeQtySection, props))
  await page.unfold()
  return { page, props }
}

it('the quantities by size are typed and saved as numbers; typed ones stay when the style is read again', async () => {
  server.answers['rpc.fn_itemx_size_qty_get'] = RECIPE
  server.answers['rpc.fn_itemx_size_qty_save'] = RECIPE
  const { page, props } = await section(7)
  await page.type('2.5', 'label:nth-of-type(2) input')
  await page.show({ ...props, version: 2 })
  await page.press('SAVE')
  expect(called('fn_itemx_size_qty_save')).toMatchObject({
    p_recipe_id: 7,
    p_lines: [{ line_no: 1, axis: 'SIZE', by: { 40: 3, 41: 2.5 } }],
  })
  expect(flash).toHaveBeenCalledWith('Quantities by size saved')
  await page.type('', 'select')
  await page.press('SAVE')
  expect(called('fn_itemx_size_qty_save')).toMatchObject({ p_lines: [] })
})

it('without a recipe there is a link to add one; a released recipe cannot be changed', async () => {
  const { page, props } = await section(null)
  expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/admin/goods&services/recipes')
  server.answers['rpc.fn_itemx_size_qty_get'] = { ...RECIPE, status: 'RELEASED' }
  await page.show({ ...props, recipeId: 8 })
  expect(page.text()).toContain('THE RECIPE IS RELEASED')
  expect(page.button('SAVE')).toBeUndefined()
})

it('quantities that cannot be read say why and are asked again', async () => {
  server.answers['rpc.fn_itemx_size_qty_get'] = NO
  const { page } = await section(7)
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_itemx_size_qty_get'] = RECIPE
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('FABRIC')
})

const tax = async (more = {}) => {
  const meta = {
    ...{ is_platform_admin: true, can_write: true },
    tax_codes: [
      { tax_code: 'EG-VAT-14', country_code: 'EG', tax_kind: 'VAT', rate_pct: 14, name_en: 'VAT', active: true },
    ],
    types: [{ code: 'RAW', kind: 'GOODS', inventory_account: '1200' }],
    ...more,
  } as unknown as Any
  const page = await kept(partOf(TaxTab, { meta, supabase: db(), tenant: 'c1', flash, reloadMeta } as P))
  await page.unfold()
  return page
}

it('a tax code is added in capitals, and one that is refused stays open', async () => {
  const page = await tax()
  await page.press('+ NEW TAX CODE')
  const drawer = '[role=dialog] input'
  expect(page.button('SAVE') && page.at.querySelector('[role=dialog]')?.textContent).toContain('New tax code')
  await page.type('eg table!8', drawer)
  await page.type('eg1', `${drawer}:not([placeholder])`)
  const names = [...page.at.querySelectorAll<HTMLInputElement>(drawer)]
  expect(names[0].value).toBe('EGTABLE8')
  expect(names[1].value).toBe('EG')
  names[3].setAttribute('data-name', '')
  await page.type('Table tax', '[data-name]')
  server.answers['rpc.fn_itemx_tax_save'] = NO
  const save = () =>
    act(async () =>
      [...page.at.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
        .find(b => b.textContent === 'SAVE')
        ?.click(),
    )
  await save()
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(page.at.querySelector('[role=dialog]')).not.toBeNull()
  server.answers['rpc.fn_itemx_tax_save'] = {}
  await save()
  expect(called('fn_itemx_tax_save')?.p_tax).toMatchObject({
    ...{ tax_code: 'EGTABLE8', country_code: 'EG', tax_kind: 'VAT', rate_pct: '0', name_en: 'Table tax', active: true },
  })
  expect(page.at.querySelector('[role=dialog]')).toBeNull()
  expect(reloadMeta).toHaveBeenCalled()
})

it('a row of a tax code opens it only for a platform admin', async () => {
  const page = await tax()
  await act(async () => page.at.querySelector<HTMLElement>('tbody tr')?.click())
  expect(page.at.querySelector('[role=dialog]')?.textContent).toContain('EG-VAT-14')
  await page.press('CANCEL')
  await page.leave()
  const other = await tax({ is_platform_admin: false, can_write: false })
  await act(async () => other.at.querySelector<HTMLElement>('tbody tr')?.click())
  expect(other.at.querySelector('[role=dialog]')).toBeNull()
  expect(other.button('SAVE')).toBeUndefined()
})

it('the accounts of a type are saved with what was not changed', async () => {
  const page = await tax()
  await page.type('5100', 'td:nth-child(4) input')
  await page.press('SAVE')
  expect(called('fn_itemx_type_accounts_save')).toMatchObject({
    ...{ p_tenant: 'c1', p_type: 'RAW' },
    p_acc: { inventory_account: '1200', cogs_account: '5100', revenue_account: '', expense_account: '' },
  })
  expect(flash).toHaveBeenLastCalledWith('Accounts saved')
  server.answers['rpc.fn_itemx_type_accounts_save'] = NO
  await page.press('SAVE')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
})
