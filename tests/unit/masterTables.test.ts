// @vitest-environment jsdom
// Master Data: the list that opens first, one row saved, renamed or deleted, and what is said when the database refuses.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { useMasterTables } from '@/features/master-data/hooks/useMasterTables'

const NO = { error: { message: 'Not allowed' } }
const GONE = 'This row was changed or deleted by somebody else. Reload the page.'
const COLS = [
  { n: 'CODE', t: 'text', req: true },
  { n: 'DAYS', t: 'number' },
]
const list = (id: string, code: string, scope = 'company') => ({
  id,
  code,
  title: `List ${code}`,
  scope,
  tenant_id: null,
  key_cols: ['CODE'],
  cols: COLS,
})
const row = (key: string, days = 1) => ({
  tenant_id: 'org-1',
  row_key: key,
  data: { CODE: key, DAYS: days },
  updated_at: '2026-12-24',
  total: '7',
})
const HOME = {
  mdx_tables: [list('t1', 'AAA'), list('t2', 'BBB'), list('t3', 'CCC', 'portal')],
  'rpc.mdx_my_levels': [{ table_id: 't1', lvl: 'O' }],
  'rpc.mdx_counts': [{ table_id: 't1', n: '7' }],
  'rpc.mdx_page_by': [row('ONE')],
}
const confirmed = vi.fn(() => true)
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', confirmed)
})
afterEach(() => vi.unstubAllGlobals())

type Ask = Partial<Parameters<typeof useMasterTables>[0]>
async function screen(given: Record<string, unknown> = {}, { me, ...ask }: Ask = {}) {
  const fake = fakeDb({ ...HOME, ...given })
  client.db = fake.db
  const person = { tenant_id: 'org-1', organization_name: 'Delta Mills', isPlatformAdmin: false, ...me }
  const on = await screenOf(() => useMasterTables({ me: person as Ask['me'] & object, flash, ...ask }))
  await on.does(() => new Promise(go => setTimeout(go, 5))) // the rows are asked for a moment after the list was chosen
  return { ...on, ...fake, is: () => on.now.is }
}
type M = ReturnType<typeof useMasterTables>
const editing = (m: M, data: Record<string, unknown>, old: ReturnType<typeof row> | null = null) =>
  m.form.open({ row: old, data, tenant: 'org-1' } as Parameters<M['form']['open']>[0])

describe('the lists', () => {
  it('opens the first list, or the one in the address, and shows how many rows each has', async () => {
    const first = await screen()
    expect(first.is().sel?.code).toBe('AAA')
    expect(first.is().counts).toEqual({ t1: 7 })
    expect([first.is().total, first.is().rows.map(r => r.row_key)]).toEqual([7, ['ONE']])
    expect((await screen({}, { initial: 'bbb' })).is().sel?.code).toBe('BBB')
  })

  it('shows only the lists a page asks for, in the order of the page', async () => {
    const on = await screen({}, { only: ['CCC', 'AAA'] })
    expect(on.is().tables.map(t => t.code)).toEqual(['CCC', 'AAA'])
  })

  it('lists that cannot be read say so instead of looking empty', async () => {
    const on = await screen({ 'rpc.mdx_my_levels': NO })
    expect([on.is().asked, on.is().failed, on.is().tables.length]).toEqual([true, 'Not allowed', 0])
    on.answers['rpc.mdx_my_levels'] = []
    await on.does(m => m.loadTables())
    expect([on.is().failed, on.is().tables.length]).toEqual(['', 3])
  })

  it('a person writes only in lists of the own organization with the right to; an admin in all', async () => {
    const on = await screen()
    expect([on.is().canWrite, on.is().writeTenant]).toEqual([true, 'org-1'])
    await on.does(m => m.choose('t2'))
    expect(on.is().canWrite).toBe(false)
    const COMPANIES = { 'rpc.fn_companies': [{ id: 'org-2', name: 'Nile Foods' }] }
    const admin = await screen(COMPANIES, { me: { isPlatformAdmin: true } as Ask['me'] })
    expect([admin.is().canWrite, admin.is().writeTenant, admin.is().perOrganization]).toEqual([true, '', true])
    expect(['org-2', 'org-1', 'org-9'].map(admin.is().companyName)).toEqual(['Nile Foods', 'Delta Mills', '—'])
  })
})

describe('one row', () => {
  it('a new row is saved with its key, and the window closes', async () => {
    const on = await screen()
    await on.does(m => editing(m, { CODE: ' two ', DAYS: '14' }))
    await on.does(m => m.saveRow())
    expect(on.last('rpc.mdx_upsert_row', 'call')).toMatchObject({
      p_row: { table_id: 't1', tenant_id: 'org-1', data: { CODE: 'two', DAYS: 14 } },
    })
    expect(flash).toHaveBeenCalledWith(expect.stringMatching(/^Added two$/i))
    expect(on.is().form.row).toBeNull()
  })

  it.each([
    [{ DAYS: '14' }, 'CODE is required'],
    [{ CODE: 'X', DAYS: 'soon' }, 'DAYS must be a number'],
  ])('%j is not sent: %s', async (data, wrong) => {
    const on = await screen()
    await on.does(m => editing(m, data))
    await on.does(m => m.saveRow())
    expect(flash).toHaveBeenCalledWith(wrong, false)
    expect(on.last('rpc.mdx_upsert_row', 'call')).toBeUndefined()
    expect(on.is().form.row).not.toBeNull()
  })

  it('a key that exists already is not written over', async () => {
    const on = await screen({ mdx_rows: { row_key: 'TWO' } })
    await on.does(m => editing(m, { CODE: 'TWO' }))
    await on.does(m => m.saveRow())
    expect(flash).toHaveBeenCalledWith('TWO already exists', false)
    expect(on.last('rpc.mdx_upsert_row', 'call')).toBeUndefined()
  })

  it('a changed key moves the row, and a row that is gone is told', async () => {
    const on = await screen({ 'mdx_rows.update': [{ row_key: 'UNO' }] })
    await on.does(m => editing(m, { CODE: 'UNO' }, row('ONE')))
    await on.does(m => m.saveRow())
    expect(on.last('mdx_rows', 'update')).toMatchObject({ row_key: 'UNO', updated_by: null })
    expect(on.is().form.row).toBeNull()
    on.answers['mdx_rows.update'] = []
    await on.does(m => editing(m, { CODE: 'DUE' }, row('ONE')))
    await on.does(m => m.saveRow())
    expect(flash).toHaveBeenLastCalledWith(GONE, false)
    expect(on.is().form.row).not.toBeNull()
  })

  it('a refused save stays open with what was typed', async () => {
    const on = await screen({ 'rpc.mdx_upsert_row': NO })
    await on.does(m => editing(m, { CODE: 'TWO' }))
    await on.does(m => m.saveRow())
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect([on.is().form.row?.data, on.is().busy]).toEqual([{ CODE: 'TWO' }, false])
  })

  it('deletes after a yes, and does not say "Deleted" when nothing was', async () => {
    const on = await screen({ 'mdx_rows.delete': [] })
    await on.does(m => editing(m, row('ONE').data, row('ONE')))
    confirmed.mockReturnValueOnce(false)
    await on.does(m => m.deleteRow())
    expect(on.writes()).toEqual([])
    await on.does(m => m.deleteRow())
    expect(flash).toHaveBeenLastCalledWith(GONE, false)
    on.answers['mdx_rows.delete'] = NO
    await on.does(m => m.deleteRow())
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    on.answers['mdx_rows.delete'] = [{ row_key: 'ONE' }]
    await on.does(m => m.deleteRow())
    expect(flash).toHaveBeenLastCalledWith('Deleted')
    expect(on.is().form.row).toBeNull()
  })
})
