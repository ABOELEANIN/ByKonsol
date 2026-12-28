// The ORGANIZATIONS screen: what the list shows, who manages a Portal Customer and what is said after a change.
import { describe, expect, it } from 'vitest'
import {
  asCandidate,
  askedFor,
  becameText,
  becomesText,
  countBy,
  managerOf,
  shownCompanies,
  type Candidate,
  type Company,
  type CompanyInvite,
  type CompanyUser,
} from '@/features/company/lib/companies'

const company = (id: string, more: Partial<Company> = {}): Company => ({
  ...{ id, name: id, tax_id: '100', country_code: 'EG', company_type: 'customer', is_active: true },
  ...more,
})
const user = (more: Partial<CompanyUser> = {}): CompanyUser => ({
  ...{ id: 'u', tenant_id: 'nile', full_name: 'Mona', portal_role: 'logistics_manager', is_active: true },
  ...more,
})
const invite = (more: Partial<CompanyInvite> = {}): CompanyInvite => ({
  ...{ id: 'i', organization_id: 'nile', full_name: 'Ivy', portal_role: 'logistics_manager' },
  ...more,
})

describe('shownCompanies', () => {
  const all = [company('Nile Foods'), company('Delta', { company_type: 'stakeholder', tax_id: '205-7' })]
  const names = (filter: 'all' | 'customer' | 'stakeholder', search = '') =>
    shownCompanies(all, filter, search).map(c => c.name)
  it('shows one type or all', () => {
    expect(names('all')).toEqual(['Nile Foods', 'Delta'])
    expect(names('customer')).toEqual(['Nile Foods'])
    expect(names('stakeholder')).toEqual(['Delta'])
  })
  it('finds a part of the name in any capitals, or a part of the tax ID', () => {
    expect(names('all', 'nILE f')).toEqual(['Nile Foods'])
    expect(names('all', '05-7')).toEqual(['Delta'])
    expect(names('customer', '05-7')).toEqual([])
  })
  it('can search when an organization has no tax ID', () => {
    expect(shownCompanies([...all, company('Platform', { tax_id: null })], 'all', 'plat').map(c => c.name)).toEqual([
      'Platform',
    ])
    expect(shownCompanies([company('Platform', { tax_id: null })], 'all', '205')).toEqual([])
  })
})

it('counts the rows of each organization', () => {
  const n = countBy([{ c: 'a' }, { c: 'b' }, { c: 'a' }], r => r.c)
  expect([...n]).toEqual([
    ['a', 2],
    ['b', 1],
  ])
})

describe('managerOf', () => {
  it('is the active Logistics Manager of that organization', () => {
    expect(managerOf('nile', [user()], [invite()])).toEqual({ name: 'Mona', pending: false })
  })
  it('is the invited person while nobody has a login', () => {
    expect(managerOf('nile', [user({ is_active: false })], [invite()])).toEqual({ name: 'Ivy', pending: true })
  })
  it('is nobody when only others are there', () => {
    const users = [user({ tenant_id: 'delta' }), user({ portal_role: 'stakeholder_user' })]
    const invites = [invite({ organization_id: 'delta' }), invite({ portal_role: 'stakeholder_admin' })]
    expect(managerOf('nile', users, invites)).toBeNull()
  })
})

describe('an external organization becomes a customer', () => {
  const pick: Candidate = { ...asCandidate(company('Delta')), listed_by: 0 }
  it('takes the open organization over', () => {
    expect(pick).toEqual({ id: 'Delta', name: 'Delta', tax_id: '100', country: 'EG', temporary: false, listed_by: 0 })
  })
  it('takes the organization of a request over', () => {
    const asked = { organization_id: 'o1', organization_name: 'Delta', tax_id: '7', country_code: null }
    expect(asCandidate(askedFor(asked))).toMatchObject({ id: 'o1', name: 'Delta', tax_id: '7', country: null })
  })
  it('says before what happens, and who is asked', () => {
    expect(becomesText('Delta', 0)).toHaveLength(2)
    expect(becomesText('Delta', 0)[0]).toMatch(/^Delta keeps its ID/)
    expect(becomesText('Delta', 3).slice(2).join(' ')).toMatch(
      /sends it a connection request.*Until its Logistics Manager/,
    )
  })
  it('says after what was done', () => {
    const done = (connection_requests: number) => becameText({ name: 'Delta', departments: 8, connection_requests })
    expect(done(0)).toBe('Delta is now a portal customer · 8 departments')
    expect(done(1)).toBe('Delta is now a portal customer · 8 departments · 1 connection request sent')
    expect(done(2)).toBe('Delta is now a portal customer · 8 departments · 2 connection requests sent')
  })
})
