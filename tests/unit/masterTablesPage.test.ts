// @vitest-environment jsdom
// The Master Data page as a whole, the goods list, and the export results of customs custody.
import { act, type FunctionComponent } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
import { ExportResult, SavedExports } from '@/features/customs/components/custody/tabs/ExportResult'
import MasterTables from '@/features/master-data/components/MasterTables'

const NO = { error: { message: 'Not allowed' } }
let page: { leave: () => Promise<unknown> } | null = null
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
const draw = async (Part: unknown, props: object = {}) => {
  await page?.leave()
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  return p
}
afterEach(async () => {
  await page?.leave()
  page = null
})

describe('Master Data', () => {
  const list = (more: object) => ({
    ...{
      id: 't1',
      code: 'AAA',
      title: 'Colours',
      scope: 'company',
      tenant_id: null,
      key_cols: ['CODE'],
      grp: 'G',
      kind: 'list',
    },
    ...{ cols: [{ n: 'CODE', t: 'text', req: true }], ...more },
  })
  const rows = [{ tenant_id: 'o', row_key: 'RED', data: { CODE: 'RED' }, updated_at: '2026-12-24', total: 1 }]
  const me = { tenant_id: 'o', organization_name: 'Delta', isPlatformAdmin: false }
  const open = async (answers: object, who: object = {}) => {
    now.db = fakeDb({ mdx_tables: [list({})], 'rpc.mdx_page_by': rows, ...answers }).db
    const p = await draw(MasterTables, { me: { ...me, ...who } })
    await wait(300)
    return p
  }
  it('without a list there is nothing to choose', async () => {
    expect((await open({ mdx_tables: [] })).text()).toContain('SELECT A TABLE')
  })
  it('a row is opened and closed', async () => {
    const p = await open({ 'rpc.mdx_my_levels': [{ table_id: 't1', lvl: 'O' }] })
    await act(async () => p.at.querySelector<HTMLElement>('tbody tr')?.click())
    expect(document.body.textContent).toMatch(/RED/)
    const close = [...document.querySelectorAll('button')].find(b => /^(CANCEL|CLOSE)$/i.test(b.textContent || ''))
    expect(close).toBeDefined()
    await act(async () => close?.click())
    expect(p.at.querySelectorAll('tbody tr')).toHaveLength(1)
  })
  it('an empty list, and one that cannot be read, are told apart', async () => {
    expect((await open({ 'rpc.mdx_page_by': [] })).text()).toContain('NO ROWS YET')
    const p = await open({ 'rpc.mdx_page_by': NO })
    expect(p.text()).toContain('Not allowed')
    expect(p.text()).not.toContain('NO ROWS YET')
  })
  it('an admin designs a new table and imports rows', async () => {
    const access = { lm: 'A', int: 'R', ext: 'N' }
    const p = await open(
      { mdx_tables: [list({ access })], 'rpc.fn_companies': [{ id: 'nile', name: 'Nile' }] },
      { isPlatformAdmin: true },
    )
    const names = [...p.at.querySelectorAll('button')].map(b => b.textContent || '')
    for (const name of names.filter(n => /IMPORT|NEW TABLE|\+ TABLE/i.test(n))) {
      await p.press(name)
      const shut = [...document.querySelectorAll('button')].find(b => /^(CANCEL|CLOSE)$/i.test(b.textContent || ''))
      expect(shut, name).toBeDefined()
      await act(async () => shut?.click())
    }
    await act(async () => p.at.querySelector<HTMLElement>('tbody tr')?.click())
    expect(document.body.textContent).toMatch(/RED/)
  })
})

describe('goods that left custody', () => {
  const res = { item_code: 'FLOUR', qty: 5, uom: 'KG', recipe_id: 3, recipe_version: 1 }
  it('a preview, and one that is saved with a norm of customs', async () => {
    const p = await draw(ExportResult, { res })
    expect(p.text()).toMatch(/PREVIEW · FLOUR.*ENGINEERING RECIPE/)
    expect(p.text()).not.toContain('NOT IN CUSTODY')
    const more = {
      ...{ committed: true, consumption_id: 9, approval_id: 4, totals_by_item: { WHEAT: { uom: 'KG', NET: 4 } } },
      not_in_custody: [{ item_code: 'WHEAT', qty_not_in_custody: 2 }],
    }
    await p.show({ res: { ...res, ...more } })
    expect(p.text()).toMatch(/SAVED AS #9.*CUSTOMS NORM 4.*WHEAT.*NOT IN CUSTODY.*WHEAT: 2/)
  })
  it('the saved ones, and which were reversed', async () => {
    const openView = vi.fn()
    const p = await draw(SavedExports, { m: { homeV: {}, openView } })
    expect(p.text()).toContain('NONE SAVED YET')
    const c = { consumption_id: 1, item_code: 'FLOUR', qty: 5, uom: 'KG', as_of: '2026-12-01' }
    const consumptions = [
      { ...c, kind: 'REVERSAL', reverses_id: 7 },
      { ...c, consumption_id: 2, reversed: true },
      { ...c, consumption_id: 3 },
    ]
    await p.show({ m: { homeV: { consumptions }, openView } })
    expect(p.text()).toMatch(/REVERSAL OF #7.*REVERSED.*ACTIVE/)
    await act(async () => p.at.querySelectorAll<HTMLElement>('tbody tr')[1].click())
    expect(openView).toHaveBeenCalledWith(2)
  })
})
