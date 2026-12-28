// @vitest-environment jsdom
// The lists of orders, of goods and services, of external organizations and of all organizations: which answer is shown, and what a list says that
// could not be read. An empty list means "there are none".
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client, seen } = vi.hoisted(() => ({
  flash: vi.fn(),
  client: { db: {} as object },
  seen: { list: undefined as unknown, kept: [] as unknown[] },
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/cache/lastSeen', () => ({
  lastGet: async () => seen.list,
  lastPut: async (...of: unknown[]) => void seen.kept.push(of[1]),
}))
import { useCompanies } from '@/features/company/components/useCompanies'
import { useItemsList } from '@/features/items/hooks/useItemsList'
import { useOrderLinks, useOrderList } from '@/features/orders/hooks/useOrderList'
import { usePartnerList } from '@/features/partners/hooks/usePartnerList'

const NO = { error: { message: 'Not allowed' } }
const typing = () => new Promise(go => setTimeout(go, 330)) // the lists wait 300 ms after the last key
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(seen, { list: undefined, kept: [] })
})
async function screen<T>(hook: (db: Db) => T, given: Record<string, unknown>) {
  const fake = fakeDb(given)
  client.db = fake.db
  const on = await screenOf(() => hook(fake.db as unknown as Db))
  const asked = (fn: string) =>
    fake.calls.filter(c => c.on === `rpc.${fn}`).map(c => c.value as Record<string, unknown>)
  return { ...on, ...fake, asked }
}

describe('orders', () => {
  const ORDER = {
    id: 'o1',
    order_no: 'PO-1',
    party_organization_id: 'mill',
    lines: [{ line_no: 2 }, { line_no: 1 }],
  }
  const HOME = { purchase_orders: [ORDER], 'rpc.fn_companies': [{ id: 'mill', name: 'Delta Mills' }] }
  const orders = (given = {}) =>
    screen(supabase => useOrderList({ supabase, kind: 'PO', company: 'org-1', flash }), { ...HOME, ...given })

  it('come with their external organization and their lines in order, and are kept for the next visit', async () => {
    const { now } = await orders()
    expect(now.is.orders[0]).toMatchObject({ stakeholders: { name: 'Delta Mills' }, lines: [{ line_no: 1 }, {}] })
    expect([now.is.why, now.is.loading, seen.kept]).toEqual(['', false, ['orders:PO:org-1']])
  })

  it('that cannot be read stay as they were seen last time, with the reason', async () => {
    seen.list = { orders: [{ ...ORDER, order_no: 'PO-OLD' }], parties: [] }
    const { now, does, answers } = await orders({ purchase_orders: NO })
    expect([now.is.why, now.is.orders.map(o => o.order_no), seen.kept]).toEqual(['Not allowed', ['PO-OLD'], []])
    answers.purchase_orders = [ORDER]
    await does(m => m.load())
    expect([now.is.why, now.is.orders.map(o => o.order_no)]).toEqual(['', ['PO-1']])
  })

  it('more than 1,000 are all read: a search must find the old ones too', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ ...ORDER, id: `o${i}`, order_no: `PO-${i}` }))
    const page = (c: Call) => {
      const [, from, to] = c.filters.find(f => f[0] === 'range') as [string, number, number]
      return all.slice(from, to + 1)
    }
    const { now, does, answers } = await orders({ purchase_orders: page })
    expect([now.is.orders.length, now.is.orders.at(-1)?.order_no]).toEqual([2300, 'PO-2299'])
    answers.purchase_orders = (c: Call) => ((page(c)[0]?.id ?? '') === 'o1000' ? NO : page(c))
    await does(m => m.load())
    expect(now.is.why).toBe('Not allowed') // a part of the list is not the list
  })

  it('links that cannot be read are told: the order of another organization would look as if it had none', async () => {
    const { now } = await screen(
      supabase => useOrderLinks({ supabase, kind: 'PO', company: 'org-1', flash }, 'org-1'),
      { 'rpc.fn_shared_orders': [{ id: 's1' }], 'rpc.fn_order_links_mine': NO },
    )
    expect([flash.mock.lastCall, now.is.shared.length]).toEqual([['Not allowed', false], 1])
  })
})

describe('goods and services', () => {
  const page = (c: Call) => {
    const { p_tenant, p_q } = c.value as { p_tenant: string | null; p_q: string | null }
    return { rows: [{ id: `${p_tenant}/${p_q}`, tenant_id: 'org-2' }], total: '250' }
  }
  const meta = (c: Call) => ({ can_write: true, columns: [], of: (c.value as { p_tenant: string }).p_tenant })
  const HOME = { 'rpc.fn_items_page_by': page, 'rpc.fn_item_meta': meta }
  const items = (given = {}, admin = true) =>
    screen(() => useItemsList({ isPlatformAdmin: admin, flash }), { ...HOME, ...given })
  const ids = (m: ReturnType<typeof useItemsList>) => m.rows.map(r => (r as unknown as { id: string }).id)

  it('search and filters start at the first page again', async () => {
    const { now, does } = await items()
    expect([ids(now.is), now.is.total, now.is.canAdd]).toEqual([['null/null'], 250, false])
    await does(m => m.setOffset(100))
    await does(m => m.setQ('yarn'))
    await does(typing)
    expect([ids(now.is), now.is.offset, now.is.filtered]).toEqual([['null/yarn'], 0, true])
  })

  it('rows and lists of one organization never stand under another one', async () => {
    const { now, does, answers } = await items()
    await does(m => m.chooseCompany('org-1'))
    expect([ids(now.is), now.is.canAdd]).toEqual([['org-1/null'], true])
    Object.assign(answers, { 'rpc.fn_items_page_by': NO, 'rpc.fn_item_meta': NO })
    await does(m => m.chooseCompany('org-9'))
    expect([now.is.why, ids(now.is), now.is.total, now.is.canAdd]).toEqual(['Not allowed', [], 0, false])
    await does(m => m.open(null))
    expect(now.is.edit).toBeNull()
  })

  it('an admin opens a row with the lists of its own organization', async () => {
    const { now, does } = await items()
    await does(m => m.open(m.rows[0]))
    expect(now.is.edit?.meta).toMatchObject({ of: 'org-2' })
    await does(m => m.close())
    expect(now.is.edit).toBeNull()
  })
})

describe('external organizations', () => {
  const HOME = {
    'rpc.fn_pv2_list': { rows: [{ id: 'r1', name: 'Mill' }], next: 'r1' },
    'rpc.fn_pv2_counts': { all: 2, pending: 0, countries: [], roles: [] },
    role_types: [
      { code: 'SUPPLIER', portal_only: false },
      { code: 'PORTAL', portal_only: true },
    ],
  }
  const partners = (given = {}, isPlatformAdmin = false) =>
    screen(() => usePartnerList({ tenantId: 'org-1', isPlatformAdmin, initialQ: '', flash }), {
      ...HOME,
      ...given,
    })

  it.each([
    ['role_types', false],
    ['tenants', true],
    ['rpc.fn_companies', true],
  ])('says so when the choices of %s cannot be read', async (on, admin) => {
    await partners({ tenants: [{ id: 'org-1' }], [on]: NO }, admin)
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
  })

  it('more are added below; a new choice starts again', async () => {
    const { now, does, answers } = await partners()
    expect(now.is.assignable.map(r => r.code)).toEqual(['SUPPLIER']) // the other role is for the portal itself
    answers['rpc.fn_pv2_list'] = { rows: [{ id: 'r2', name: 'Weaver' }], next: null }
    await does(m => m.loadMore())
    expect([now.is.rows.map(r => r.id), now.is.canLoadMore]).toEqual([['r1', 'r2'], false])
    await does(m => m.setRole('SUPPLIER'))
    expect(now.is.rows.map(r => r.id)).toEqual(['r2'])
  })

  it('a refusal keeps the rows of the same choice, and takes away those of another', async () => {
    const { now, does, answers } = await partners()
    answers['rpc.fn_pv2_list'] = NO
    await does(m => m.retry())
    expect([now.is.failed, now.is.rows.length]).toEqual(['Not allowed', 1])
    await does(m => m.setCountry('EG'))
    expect([now.is.failed, now.is.rows.length]).toEqual(['Not allowed', 0])
  })
})

describe('organizations', () => {
  const GIVEN = {
    'rpc.fn_companies': [{ id: 'c1', name: 'Cotton Mill', company_type: 'customer', tax_id: '100' }],
    users: [{ id: 'u1', tenant_id: 'c1', full_name: 'Mona', portal_role: 'logistics_manager', is_active: true }],
    portal_invites: [],
    departments: [{ id: 'd1', organization_id: 'c1' }],
  }

  it('the number of people, of departments and the manager are of the same reading', async () => {
    const { now } = await screen(() => useCompanies(), GIVEN)
    expect([now.is.asked, now.is.shown.length, now.is.usersOf('c1'), now.is.deptsOf('c1')]).toEqual([true, 1, 1, 1])
    expect(now.is.lmOf('c1')).toEqual({ name: 'Mona', pending: false })
  })

  it('people that cannot be read are not 0 people without a manager', async () => {
    const { now, does, answers } = await screen(() => useCompanies(), { ...GIVEN, users: NO })
    expect([now.is.asked, now.is.why, now.is.shown]).toEqual([false, 'Not allowed', []])
    answers.users = GIVEN.users
    await does(m => m.load())
    expect([now.is.asked, now.is.why, now.is.usersOf('c1')]).toEqual([true, '', 1])
    answers.users = NO
    await does(m => m.load())
    expect([now.is.why, now.is.usersOf('c1')]).toEqual(['Not allowed', 1])
  })
})
