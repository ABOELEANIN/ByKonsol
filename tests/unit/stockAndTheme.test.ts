// @vitest-environment jsdom
// GOODS & SERVICES SETUP > STOCK, and the themes a person builds under SETTINGS > APPEARANCE.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AppearanceCard from '@/features/appearance/components/AppearanceCard'
import { apGet } from '@/features/appearance/data/store'
import { DEFAULT_DARK, DEFAULT_LIGHT, PRESETS } from '@/features/appearance/lib/themes'
import { StockTab } from '@/features/items/components/setup/StockTab'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
const reload = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  server = fakeDb({}, { id: 'me' })
  backend.is = server.db
  vi.stubGlobal('location', { reload, href: window.location.href })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  localStorage.clear()
  reload.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const refused = { error: { message: 'Not allowed' } }
const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(300)))
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const boxOf = (part: Part, label: string) => {
  const boxes = [...part.at.querySelectorAll<HTMLInputElement>('input,select')]
  const named = (b: Element) =>
    document.getElementById(b.getAttribute('aria-labelledby') || '-') ?? b.closest('label')?.firstElementChild
  part.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
  const box = boxes.find(b => named(b)?.textContent?.startsWith(label))
  box?.setAttribute('data-at', '')
  return box
}
const fill = async (part: Part, label: string, value: string) => {
  boxOf(part, label)
  await part.type(value, '[data-at]')
}

const sites = [
  { code: 'MAIN', name: 'Main store', regime: 'DOMESTIC' },
  { code: 'FREE', name: 'Free zone', regime: 'FREE_ZONE' },
]
const stock = {
  below_reorder: [{ item_code: 'A-1', item_name: 'Lamp', on_hand: 1, reorder_point: 5, reorder_qty: 10 }],
  balances: [
    {
      item_code: 'A-1',
      item_name: 'Lamp',
      site: 'MAIN',
      qty: -1,
      uom: 'PCS',
      expiry: '2020-01-01',
      last: '2026-12-01',
    },
    { item_code: 'B-1', item_name: 'Cable', site: 'FREE', bin: 'B7', lot: 'L9', qty: 4, uom: 'PCS' },
  ],
  moves: [
    { id: 7, moved_at: '2026-12-01', item_code: 'A-1', site_code: 'MAIN', move_type: 'ISSUE', qty: -1 },
    { id: 8, moved_at: '2026-12-01', item_code: 'B-1', site_code: 'FREE', lot_no: 'L9', move_type: 'RECEIPT', qty: 4 },
  ],
}
const stockTab = async (meta: object = { can_write: true, sites }) => {
  const props = { meta, supabase: server.db, tenant: 'o1', flash: vi.fn(), reloadMeta: vi.fn() }
  const part = await partOf(StockTab, props as unknown as Parameters<typeof StockTab>[0])
  await later()
  await part.unfold()
  return { part, ...props }
}

it('stock of one site, and a list that could not be read is not called empty', async () => {
  server.answers['rpc.fn_itemx_stock'] = refused
  const { part } = await stockTab()
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('NO STOCK YET')
  server.answers['rpc.fn_itemx_stock'] = stock
  const free = [...part.at.querySelectorAll<HTMLElement>('[role=button]')].find(b => b.textContent?.startsWith('FREE'))!
  await act(async () => free.click())
  await later()
  expect(server.last('rpc.fn_itemx_stock', 'call')).toMatchObject({ p_site: 'FREE', p_q: null, p_tenant: 'o1' })
  expect(part.text()).toContain('BELOW REORDER POINT')
  expect(part.text()).toContain('L9')
  await part.leave()
  const reader = await stockTab({ can_write: false, sites: [] })
  expect(reader.part.text()).toContain('ADD A SITE FIRST')
  expect(reader.part.button('+ NEW SITE')).toBeUndefined()
  await reader.part.leave()
})

it('a stock move is posted for the good that was picked; words that were not picked do not stay in the box', async () => {
  server.answers['rpc.fn_itemx_stock'] = stock
  server.answers['rpc.fn_itemx_item_search'] = [{ code: 'A-1', name: 'Lamp' }]
  const { part, flash } = await stockTab()
  await part.press('+ POST STOCK MOVE')
  const search = () => part.at.querySelector<HTMLInputElement>('[placeholder^="Code or words"]')!
  await part.type('lam', '[placeholder^="Code or words"]')
  await later()
  await part.press('A-1Lamp')
  expect(search().value).toBe('A-1')
  await part.type('B-1', '[placeholder^="Code or words"]')
  await act(async () => void search().dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  expect(search().value).toBe('A-1')

  await fill(part, 'MOVE TYPE', 'TRANSFER')
  await fill(part, 'QUANTITY', '3')
  expect(part.button('POST')?.disabled).toBe(true) // no second site yet
  await fill(part, 'TO SITE', 'FREE')
  server.answers['rpc.fn_itemx_stock_post'] = refused
  await part.press('POST')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(boxOf(part, 'QUANTITY')?.value).toBe('3')
  delete server.answers['rpc.fn_itemx_stock_post']
  await part.press('POST')
  expect(server.last('rpc.fn_itemx_stock_post', 'call')).toMatchObject({
    p_move: { item_code: 'A-1', qty: '3', site_code: 'MAIN', to_site: 'FREE', unit_cost: '' },
  })
  expect(part.button('POST')).toBeUndefined()
  await part.leave()
})

it('a new site gets a clean code; the customs regime of a saved one stays', async () => {
  server.answers['rpc.fn_itemx_stock'] = stock
  const { part, reloadMeta } = await stockTab()
  await part.press('+ NEW SITE')
  await fill(part, 'SITE CODE', 'north 1!')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await fill(part, 'NAME', 'North')
  await fill(part, 'CUSTOMS REGIME', 'BONDED')
  // a site needs a place
  expect(part.button('SAVE')?.disabled).toBe(true)
  server.answers['rpc.fn_place_search'] = [{ place: 'UNL:EGCAI', code: 'EGCAI', name: 'Cairo', country: 'EG' }]
  await part.type('cairo', '[placeholder^="UN/LOCODE"]')
  await act(() => vi.advanceTimersByTimeAsync(300))
  await act(async () => part.at.querySelector<HTMLElement>('[role=option]')!.click())
  await part.press('SAVE')
  expect(server.last('rpc.fn_itemx_site_save', 'call')).toMatchObject({
    ...{ p_is_new: true, p_site: { code: 'NORTH1', name: 'North', regime: 'BONDED', place: 'UNL:EGCAI' } },
  })
  expect(reloadMeta).toHaveBeenCalledTimes(1)
  const edit = [...part.at.querySelectorAll<HTMLElement>('[role=button]')].find(b => b.textContent === 'EDIT')!
  await act(async () => edit.click())
  expect(boxOf(part, 'CUSTOMS REGIME')?.disabled).toBe(true)
  await part.leave()
})

const mine = { ...PRESETS[0], id: 'own-1', name: 'HARBOUR' }
const appearance = async (saved: object) => {
  localStorage.setItem('byk-appearance', JSON.stringify(saved))
  const card = await partOf(AppearanceCard, {})
  await card.unfold()
  return card
}

it('a theme of my own: wrong colours are refused, then it is saved and used', async () => {
  const part = await appearance({})
  expect(part.text()).toContain('VOID DARK (DEFAULT)')
  await part.press('+ BUILD MY OWN')
  await fill(part, 'THEME NAME', 'night shift')
  const hex = [...part.at.querySelectorAll<HTMLInputElement>('input')].find(
    i => i.type !== 'color' && /^#/.test(i.value),
  )!
  hex.setAttribute('data-hex', '')
  await part.type('#12', '[data-hex]')
  await part.press('SAVE AND USE')
  expect(part.text()).toContain('Each colour must be written as #RRGGBB')
  expect(reload).not.toHaveBeenCalled()
  await part.type('#123456', '[data-hex]')
  await part.press('LIGHT')
  await part.press('SAVE AND USE')
  const [theme] = apGet().custom!
  expect(theme).toMatchObject({ name: 'NIGHT SHIFT', mode: 'light' })
  expect(Object.values(theme)).toContain('#123456')
  expect(apGet().theme).toBe(theme.id)
  expect(reload).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a theme is deleted on the second press; one that is being edited can still be kept', async () => {
  const part = await appearance({ theme: DEFAULT_LIGHT, custom: [mine] })
  await part.press('EDIT')
  await fill(part, 'THEME NAME', 'quay')
  await part.press('DELETE')
  expect(apGet().custom).toHaveLength(1)
  await part.press('SURE?')
  expect(apGet().custom).toHaveLength(0)
  expect(reload).not.toHaveBeenCalled()
  await part.press('SAVE AND USE')
  expect(apGet().custom).toMatchObject([{ id: 'own-1', name: 'QUAY' }])
  await part.leave()
})

it('deleting the theme in use goes back to the standard one; twenty of my own is the limit', async () => {
  const used = await appearance({ theme: 'own-1', custom: [mine], size: 112 })
  await used.press('DELETE')
  await used.press('SURE?')
  expect(apGet()).toMatchObject({ theme: DEFAULT_DARK, custom: [], size: 112 })
  await used.leave()
  const custom = Array.from({ length: 20 }, (_, i) => ({ ...mine, id: `own-${i}` }))
  const full = await appearance({ theme: 'system', custom })
  expect(full.text()).toContain('FOLLOW DEVICE')
  await full.press('+ BUILD MY OWN')
  await full.press('SAVE AND USE')
  expect(full.text()).toContain('You can keep up to 20 themes')
  expect(apGet().custom).toHaveLength(20)
  await full.press('CANCEL')
  await full.press('LARGE')
  await full.press('RESET TO DEFAULT')
  expect(apGet()).toMatchObject({ theme: DEFAULT_DARK, size: 100, font: 'poppins' })
  await full.leave()
})
