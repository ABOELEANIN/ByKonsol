// USERS & LOGINS: the state of each login, the filters, links from the search, and the buttons.
import { describe, expect, it } from 'vitest'
import {
  NO_FILTERS,
  filtersOfLink,
  isFiltering,
  loginRights,
  loginStatus,
  orgKind,
  rowsByCompany,
  shownGroups,
  type Filters,
  type ULCompany,
  type ULUser,
} from '@/features/company/lib/logins'

const company = (id: string, more: Partial<ULCompany> = {}): ULCompany => ({
  ...{ id, name: `${id} Ltd`, company_type: 'customer', is_platform: false, is_active: true, tax_id: null },
  ...more,
})
const user = (id: string, tenant_id: string, more: Partial<ULUser> = {}): ULUser => ({
  ...{ id, full_name: `${id} Person`, username: `${id}.login`, email: `${id}@mail.example`, tenant_id },
  ...{ portal_role: 'stakeholder_user' as const, is_active: true, is_protected: false, must_change_password: false },
  ...{ removed_at: null, department_id: null },
  ...more,
})
const platform = company('hub', { is_platform: true })
const nile = company('nile')
const vendor = company('vendor', { company_type: 'stakeholder' })
const empty = company('empty', { company_type: null })
const companies = [platform, nile, vendor, empty]
const users = [
  user('root', 'hub', { portal_role: 'super_admin' }),
  user('ann', 'nile', { portal_role: 'logistics_manager', department_id: 'd1' }),
  user('bob', 'nile', { must_change_password: true, username: null }),
  user('eve', 'vendor', { removed_at: 'x' }),
]
const invite = {
  id: 'i1',
  full_name: 'Ivy New',
  organization_id: 'nile',
  portal_role: null,
  email: null,
  username: null,
}
const rows = rowsByCompany(users, [invite], [{ id: 'd1', name: 'Finance' }], new Set())

it.each([
  [{}, 'active'],
  [{ must_change_password: true }, 'temp'],
  [{ is_active: false, must_change_password: true }, 'inactive'],
  [{ is_active: null }, 'inactive'],
  [{ is_active: false, removed_at: 'x' }, 'removed'],
] as const)('a login with %o is %s', (more, status) =>
  expect(loginStatus(user('u', 'nile', more), new Set())).toBe(status),
)

it('a password that was reset just now is temporary', () => {
  expect(loginStatus(user('u', 'nile'), new Set(['u']))).toBe('temp')
  expect(loginStatus(user('u', 'nile'), new Set(['v']))).toBe('active')
})

it('invited people stand after the users, without a login', () => {
  expect(rows.get('nile')!.map(r => [r.name, r.login, r.department, r.status])).toEqual([
    ['ann Person', 'ann.login', 'Finance', 'active'],
    ['bob Person', 'bob@mail.example', '', 'temp'],
    ['Ivy New', '', '', 'awaiting'],
  ])
  expect(rows.get('empty')).toBeUndefined()
})

describe('filters', () => {
  const shown = (part: Partial<Filters>) =>
    shownGroups(companies, rows, { ...NO_FILTERS, ...part })
      .map(g => [g.c.id, ...g.rows.map(r => r.id)].join(' '))
      .join(', ')
  it.each<[Partial<Filters>, string]>([
    [{}, 'hub root, nile ann bob i1, vendor eve, empty'],
    [{ q: ' ' }, 'hub root, nile ann bob i1, vendor eve, empty'],
    [{ kind: 'customer' }, 'nile ann bob i1, empty'],
    [{ kind: 'platform' }, 'hub root'],
    [{ kind: 'stakeholder' }, 'vendor eve'],
    [{ company: 'empty' }, 'empty'],
    [{ role: 'logistics_manager' }, 'nile ann'],
    [{ status: 'awaiting' }, 'nile i1'],
    [{ status: 'removed', company: 'nile' }, ''],
    [{ q: 'FINANCE' }, 'nile ann'],
    [{ q: 'logistics manager' }, 'nile ann'],
    [{ q: 'bob.login' }, ''], // has no username
    [{ q: 'ann@mail' }, 'nile ann'], // the email counts also when the username is shown
    [{ q: 'nile ltd' }, 'nile ann bob i1'],
    [{ q: 'nile', status: 'temp' }, 'nile bob'],
    [{ q: 'nobody' }, ''],
  ])('%o shows %s', (part, ids) => expect(shown(part)).toBe(ids))
  it('knows when something is filtered', () => {
    expect(isFiltering(NO_FILTERS)).toBe(false)
    expect(isFiltering({ ...NO_FILTERS, q: '  ' })).toBe(false)
    for (const f of [
      { q: 'a' },
      { kind: 'customer' },
      { role: 'super_admin' },
      { status: 'temp' },
      { company: 'nile' },
    ])
      expect(isFiltering({ ...NO_FILTERS, ...f } as Filters)).toBe(true)
  })
  it('an organization without a type is a customer', () => {
    expect(companies.map(orgKind)).toEqual(['platform', 'customer', 'stakeholder', 'customer'])
  })
})

it.each<[string, Partial<Filters>, string]>([
  ['', {}, ''],
  ['?q=logistics%20manager', { q: 'logistics manager' }, ''],
  ['?status=awaiting', { status: 'awaiting' }, ''],
  ['?status=toString', {}, ''],
  ['?company=nile&q=Ivy', { company: 'nile', q: 'Ivy' }, ''],
  ['?user=ann', { company: 'nile' }, 'ann'],
  ['?user=gone&company=nile', { company: 'nile' }, 'gone'],
])('the link %s', (link, part, focus) =>
  expect(filtersOfLink(link, users)).toEqual({ filters: { ...NO_FILTERS, ...part }, user: focus }),
)

describe('the buttons of a user', () => {
  const root = { id: 'root', role: 'super_admin' as const }
  const admin = { id: 'adm', role: 'portal_admin' as const }
  const buttons = (viewer: typeof root | typeof admin | { id: string; role: null }, c: ULCompany, u: ULUser) =>
    Object.entries(loginRights(viewer, c, u))
      .filter(([, on]) => on)
      .map(([name]) => name)
      .join(' ')
  const lm = user('lm', 'nile', { portal_role: 'logistics_manager' })
  it.each([
    ['a user, for a Super Admin', root, nile, user('u', 'nile'), 'makeManager makeDirector'],
    ['a user, for a Portal Admin', admin, nile, user('u', 'nile'), 'makeManager'],
    ['a user, for somebody else', { id: 'x', role: null }, nile, user('u', 'nile'), ''],
    ['a user of an external organization', root, vendor, user('u', 'vendor'), ''],
    ['a Logistics Manager, for a Super Admin', root, nile, lm, 'makeDirector resetPassword'],
    ['a Logistics Manager, for a Portal Admin', admin, nile, lm, 'resetPassword'],
    ['a Logistics Manager without a username', admin, nile, { ...lm, username: null }, ''],
    ['a Logistics Manager who is switched off', admin, nile, { ...lm, is_active: false }, 'resetPassword'],
    ['themselves', { ...admin, id: 'lm' }, nile, lm, ''],
    ['a director', root, nile, user('u', 'nile', { portal_role: 'logistics_director' }), ''],
    ['a Portal Admin', root, nile, user('u', 'nile', { portal_role: 'portal_admin' }), ''],
    ['a removed person', root, nile, { ...lm, removed_at: 'x' }, ''],
    ['a protected account', root, nile, { ...lm, is_protected: true }, ''],
  ])('%s', (_, viewer, c, u, shown) => expect(buttons(viewer, c, u)).toBe(shown))
})
