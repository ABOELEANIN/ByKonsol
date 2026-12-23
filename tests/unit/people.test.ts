// The people of an organization: which buttons each role sees, and how the lists name and sort people.
import { describe, expect, it } from 'vitest'
import {
  canManage,
  departmentsByPerson,
  editableRoles,
  grantableRoles,
  inviteRights,
  managerName,
  managerOptions,
  nextSort,
  personForm,
  personRights,
  roleName,
  sameIds,
  sortPeople,
  type Person,
  type Role,
  type Viewer,
} from '@/features/company/lib/people'

const person = (id: string, portal_role: Role | null, more: Partial<Person> = {}): Person => ({
  ...{ id, full_name: id, username: id, email: `${id}@x.com`, national_id: null, passport_number: null },
  ...{ nationality: null, phone: null, portal_role, department_id: null, manager_id: null, function_ids: null },
  ...{ is_active: true, is_protected: false, removed_at: null },
  ...more,
})
const viewer = (role: Role | null, more: Partial<Viewer> = {}): Viewer => ({
  ...{ id: 'me', role, companyType: 'customer' as const, ownCompany: true },
  ...more,
})
/** The buttons that are shown, in words. */
const buttons = (v: Viewer, p: Person) =>
  Object.entries(personRights(v, p))
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join(' ')
const all = 'change edit switchOff remove'

describe('the buttons of a person', () => {
  const user = person('u', 'stakeholder_user')
  const lm = person('lm', 'logistics_manager')
  const director = person('d', 'logistics_director')
  const external = viewer('logistics_manager', { ownCompany: false })
  it.each([
    ['a Super Admin, of a user', viewer('super_admin'), user, `${all} makeManager makeDirector`],
    ['a Super Admin, of a Logistics Manager', viewer('super_admin'), lm, `${all} makeDirector resetPassword`],
    ['a Super Admin, of a Logistics Director', viewer('super_admin'), director, `${all} makeManager`],
    ['a Super Admin, of a Portal Admin', viewer('super_admin'), person('pa', 'portal_admin'), `${all} makeManager`],
    ['a Portal Admin, of a user', viewer('portal_admin', { ownCompany: false }), user, `${all} makeManager`],
    [
      'a Portal Admin, in an external organization',
      viewer('portal_admin', { companyType: 'stakeholder' }),
      person('a', 'stakeholder_admin'),
      all,
    ],
    ['a Portal Admin, of a removed person', viewer('portal_admin'), { ...user, removed_at: 'x' }, 'restore'],
    [
      'a Portal Admin, of a person who is switched off',
      viewer('portal_admin'),
      { ...lm, is_active: false },
      `${all} resetPassword`,
    ],
    ['a Logistics Manager, of an own user', viewer('logistics_manager'), user, `${all} resetPassword`],
    [
      'a Logistics Manager, of an own user without a login',
      viewer('logistics_manager'),
      { ...user, username: null },
      all,
    ],
    ['a Logistics Manager, of an own admin', viewer('logistics_manager'), person('a', 'stakeholder_admin'), all],
    ['a Logistics Manager, of a director', viewer('logistics_manager'), director, ''],
    ['a Logistics Manager, of a removed user', viewer('logistics_manager'), { ...user, removed_at: 'x' }, ''],
    ['a Logistics Manager, in another organization', external, user, ''],
    ['an External Admin, of a user', viewer('stakeholder_admin', { companyType: 'stakeholder' }), user, all],
    ['an External Admin, of another admin', viewer('stakeholder_admin'), person('a', 'stakeholder_admin'), ''],
    ['themselves', viewer('stakeholder_user'), person('me', 'stakeholder_user'), 'edit'],
    ['themselves as Super Admin', viewer('super_admin'), person('me', 'portal_admin'), 'change edit makeManager'],
    ['a user, of another user', viewer('stakeholder_user', { ownCompany: false }), user, ''],
    ['somebody without a role', viewer(null, { ownCompany: false }), user, ''],
    ['nobody, of a protected account', viewer('super_admin'), { ...user, is_protected: true }, ''],
  ])('%s', (_, v, p, shown) => expect(buttons(v, p).split(' ').sort()).toEqual(shown.split(' ').sort()))
  it('a protected account is not managed, not even by its owner', () => {
    expect(canManage(viewer('super_admin'), { ...user, is_protected: true })).toBe(false)
    expect(buttons(viewer('super_admin'), person('me', 'super_admin', { is_protected: true }))).toBe('')
  })
})

describe('roles', () => {
  it.each([
    ['super_admin', 'customer', 'logistics_manager logistics_director stakeholder_user portal_admin'],
    ['super_admin', 'stakeholder', 'stakeholder_admin stakeholder_user'],
    ['portal_admin', 'customer', 'logistics_manager stakeholder_user'],
    ['portal_admin', 'stakeholder', 'stakeholder_admin stakeholder_user'],
    ['logistics_manager', 'customer', 'stakeholder_user'],
    ['logistics_manager', 'stakeholder', 'stakeholder_admin stakeholder_user'],
    ['stakeholder_admin', 'customer', 'stakeholder_user'],
    ['stakeholder_admin', 'stakeholder', 'stakeholder_user'],
    ['stakeholder_user', 'customer', ''],
    ['logistics_director', 'customer', ''],
    [null, 'stakeholder', ''],
  ] as const)('%s hands out, in a %s', (role, companyType, roles) =>
    expect(grantableRoles({ role, companyType }).join(' ')).toBe(roles),
  )
  it.each([
    ['super_admin', 'customer', 'stakeholder_user', 'stakeholder_user portal_admin logistics_director'],
    ['portal_admin', 'customer', 'stakeholder_user', 'stakeholder_user'],
    ['portal_admin', 'customer', 'portal_admin', 'stakeholder_user portal_admin'],
    ['portal_admin', 'customer', 'logistics_director', 'logistics_director stakeholder_user'],
    ['super_admin', 'stakeholder', 'stakeholder_user', 'stakeholder_admin stakeholder_user'],
    ['super_admin', 'stakeholder', null, 'stakeholder_admin stakeholder_user'],
  ] as const)('%s in a %s can switch %s to', (role, companyType, now, roles) =>
    expect(editableRoles({ role, companyType }, person('p', now)).join(' ')).toBe(roles),
  )
  it('users are internal in the own organization only', () => {
    expect(roleName('stakeholder_user', true)).toBe('INTERNAL USER')
    expect(roleName('stakeholder_user', false)).toBe('EXTERNAL USER')
    expect(roleName('logistics_manager', false)).toBe('LOGISTICS MANAGER')
  })
})

it.each([
  ['portal_admin', false, 'logistics_manager', true, true],
  ['logistics_manager', true, 'stakeholder_user', true, true],
  ['logistics_manager', false, 'stakeholder_admin', true, false],
  ['logistics_manager', true, 'logistics_manager', false, false],
  ['stakeholder_admin', true, 'stakeholder_user', true, true],
  ['stakeholder_admin', true, 'stakeholder_admin', false, false],
  ['stakeholder_user', true, 'stakeholder_user', false, false],
] as const)('an invitation: %s (own: %s) for a %s', (role, ownCompany, portal_role, login, remove) =>
  expect(inviteRights(viewer(role, { ownCompany }), { portal_role })).toEqual({ login, remove }),
)

describe('managers', () => {
  const people = [
    person('ann', null),
    person('off', null, { is_active: false }),
    person('gone', null, { removed_at: 'x' }),
    person('bob', null),
  ]
  it('are active people, not the person themselves', () => {
    expect(managerOptions(people).map(o => o.value)).toEqual(['ann', 'bob'])
    expect(managerOptions(people, 'ann')).toEqual([{ value: 'bob', label: 'bob' }])
  })
  it('have a name, also when they left', () => {
    expect(['ann', 'gone', 'unknown', null].map(id => managerName(people, id))).toEqual([
      'ann',
      'gone (removed)',
      'Top Management',
      'Top Management',
    ])
  })
})

it('the form shows a passport only when there is no national ID', () => {
  const form = (more: Partial<Person>) => {
    const { id_type, id_country, id_number } = personForm(person('p', null, more))
    return [id_type, id_country, id_number]
  }
  expect(form({})).toEqual(['NID', 'EG', ''])
  expect(form({ passport_number: 'A1', nationality: 'TR' })).toEqual(['PASSPORT', 'TR', 'A1'])
  expect(form({ passport_number: 'A1', national_id: '29' })).toEqual(['NID', 'EG', '29'])
  expect(personForm(person('p', 'portal_admin', { manager_id: 'm', phone: '1' }))).toMatchObject({
    ...{ full_name: 'p', username: 'p', portal_role: 'portal_admin', manager_id: 'm', phone: '1' },
  })
})

it('departments are kept per person, in the order they came', () => {
  const row = (user_id: string, department_id: string) => ({ user_id, department_id })
  expect(departmentsByPerson([row('a', '2'), row('b', '1'), row('a', '1')])).toEqual({ a: ['2', '1'], b: ['1'] })
  expect(sameIds(['1', '2'], ['2', '1'])).toBe(true)
  expect(sameIds(['1'], ['1', '2'])).toBe(false)
})

describe('sorting', () => {
  const list = ['b10', 'a', 'B2', 'c'].map(n => person(n, null, { phone: n === 'c' || n === 'a' ? 'same' : n }))
  it('counts numbers, ignores capitals, and turns around', () => {
    const names = (dir: 'asc' | 'desc') => sortPeople(list, p => p.full_name, dir).map(p => p.id)
    expect(names('asc')).toEqual(['a', 'B2', 'b10', 'c'])
    expect(names('desc')).toEqual(['c', 'b10', 'B2', 'a'])
    expect(list[0].id).toBe('b10') // the list itself stays as it was
  })
  it('puts equal texts by name', () => {
    expect(sortPeople(list, p => p.phone!, 'desc').map(p => p.id)).toEqual(['a', 'c', 'b10', 'B2'])
  })
  it('a column is chosen from A, and turned by a second click', () => {
    const name = nextSort({ key: 'role', dir: 'asc' }, 'name')
    expect(name).toEqual({ key: 'name', dir: 'asc' })
    expect(nextSort(name, 'name')).toEqual({ key: 'name', dir: 'desc' })
    expect(nextSort(nextSort(name, 'name'), 'name')).toEqual(name)
  })
})
