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

export function becameText(r: { name: string; departments: number; connection_requests: number }) {
  const parts = [`${r.name} is now a portal customer`, `${r.departments} departments`]
  if (r.connection_requests)
    parts.push(`${r.connection_requests} connection request${r.connection_requests === 1 ? '' : 's'} sent`)
  return parts.join(' · ')
}

/** What happens to the organization that was picked, one sentence each: every sentence is translated by itself. */
export function becomesText(pick: Candidate): string[] {
  const n = pick.listed_by
  const asked =
    n === 1
      ? 'The Portal Customer that lists it as an external organization gets a connection request it can accept or decline.'
      : `The ${n} Portal Customers that list it as an external organization get a connection request they can accept or decline.`
  return [
    `${pick.name} keeps its ID, so every order, shipment and Master Data link that already points to it stays in place.`,
    'It gets its default departments.',
    ...(n > 0 ? [asked] : []),
    'Then add its Logistics Manager below.',
  ]
}
