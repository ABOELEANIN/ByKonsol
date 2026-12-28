// The rules of the ORGANIZATIONS screen: what the list shows, who manages a Portal Customer and what is said after a change.
import type { CompanyType, Role } from './people'

export interface Company {
  id: string
  name: string
  tax_id: string | null
  country_code: string | null
  /** null = in the general directory: no Portal Customer works with it yet */
  company_type: CompanyType | null
  is_active: boolean
}
export interface CompanyUser {
  id: string
  tenant_id: string
  full_name: string
  portal_role: Role | null
  is_active: boolean
}
export interface CompanyInvite {
  id: string
  organization_id: string
  full_name: string
  portal_role: Role
}
/** An external organization that can become a Portal Customer. */
export interface Candidate {
  id: string
  name: string
  tax_id: string
  country: string | null
  temporary: boolean
  listed_by: number
}
export type CompanyFilter = 'all' | CompanyType
export type Manager = { name: string; pending: boolean }

export const NEW_COMPANY: Record<string, string> = { company_type: 'customer', country_code: 'EG' }

export const shownCompanies = (companies: Company[], filter: CompanyFilter, search: string) =>
  companies.filter(
    c =>
      (filter === 'all' || c.company_type === filter) &&
      (!search || c.name.toLowerCase().includes(search.toLowerCase()) || !!c.tax_id?.includes(search)),
  )

/** The organizations of the general directory that a search found: only when every type is shown */
export const alsoFound = (found: Company[], companies: Company[], filter: CompanyFilter) =>
  filter === 'all' ? found.filter(f => !companies.some(c => c.id === f.id)) : []

/** How many rows belong to each organization. */
export function countBy<T>(rows: T[], companyOf: (row: T) => string): Map<string, number> {
  const out = new Map<string, number>()
  for (const r of rows) out.set(companyOf(r), (out.get(companyOf(r)) || 0) + 1)
  return out
}

/** The Logistics Manager of an organization: an active person, or else somebody who is invited and has no login yet. */
export function managerOf(companyId: string, users: CompanyUser[], invites: CompanyInvite[]): Manager | null {
  const user = users.find(u => u.tenant_id === companyId && u.portal_role === 'logistics_manager' && u.is_active)
  if (user) return { name: user.full_name, pending: false }
  const invite = invites.find(i => i.organization_id === companyId && i.portal_role === 'logistics_manager')
  return invite ? { name: invite.full_name, pending: true } : null
}

export const asCandidate = (c: Company): Candidate => ({
  id: c.id,
  name: c.name,
  tax_id: c.tax_id ?? '',
  country: c.country_code,
  temporary: false,
  listed_by: 0,
})

/** The organization of an upgrade request (public.fn_upgrade_requests). */
export const askedFor = (r: {
  organization_id: string
  organization_name: string
  tax_id: string
  country_code: string | null
}): Company => ({
  id: r.organization_id,
  name: r.organization_name,
  tax_id: r.tax_id,
  country_code: r.country_code,
  company_type: 'stakeholder',
  is_active: true,
})

export function becameText(r: { name: string; departments: number; connection_requests: number }) {
  const parts = [`${r.name} is now a portal customer`, `${r.departments} departments`]
  if (r.connection_requests)
    parts.push(`${r.connection_requests} connection request${r.connection_requests === 1 ? '' : 's'} sent`)
  return parts.join(' · ')
}

/** What the guided upgrade shows of an organization (public.fn_upgrade_plan). */
export interface UpgradePlan {
  customer: boolean
  temporary: boolean
  tax_id: string
  country: string | null
  /** the Portal Customers that have it as an external organization: each asks it for a connection */
  listed_by: string[]
  request: { by: string | null; at: string; note: string | null } | null
  connections: { id: string; name: string; status: 'pending' | 'approved' | 'rejected' }[]
}

/** What happens to the organization that was picked, one sentence each: every sentence is translated by itself. */
export const becomesText = (name: string, listedBy: number): string[] => [
  `${name} keeps its ID, so every order, shipment and Master Data link that already points to it stays in place.`,
  'It gets its default departments.',
  ...(listedBy
    ? [
        'Each Portal Customer that has it as an external organization sends it a connection request.',
        'Until its Logistics Manager accepts, it no longer sees the orders of that Portal Customer.',
      ]
    : []),
]
