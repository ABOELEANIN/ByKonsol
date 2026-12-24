// Users & logins: every person of every organization, with the state of their login, and the filters over them.
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { isPlatformRole, type Role } from './people'

export interface ULCompany {
  id: string
  name: string
  company_type: string | null
  is_platform: boolean | null
  is_active: boolean | null
  tax_id: string | null
}
export interface ULUser {
  id: string
  full_name: string
  username: string | null
  email: string | null
  tenant_id: string
  portal_role: Role | null
  is_active: boolean | null
  is_protected: boolean | null
  must_change_password: boolean | null
  removed_at: string | null
  department_id: string | null
}
export interface ULInvite {
  id: string
  full_name: string
  organization_id: string
  portal_role: Role | null
  email: string | null
  username: string | null
}

export const STATUS_LABELS = {
  active: 'ACTIVE',
  temp: 'TEMPORARY PASSWORD',
  awaiting: 'AWAITING LOGIN',
  inactive: 'INACTIVE',
  removed: 'REMOVED',
}
export type Status = keyof typeof STATUS_LABELS
export type OrgKind = 'platform' | 'customer' | 'stakeholder'

/** One line of the list: a user, or an invited person without a login (user is null). */
export interface Row {
  id: string
  name: string
  login: string
  email: string
  companyId: string
  role: Role | null
  department: string
  status: Status
  user: ULUser | null
}

export interface Filters {
  q: string
  kind: 'all' | OrgKind
  role: Role | ''
  status: Status | ''
  company: string
}
export const NO_FILTERS: Filters = { q: '', kind: 'all', role: '', status: '', company: '' }
export const isFiltering = (f: Filters) => !!(f.q.trim() || f.role || f.status || f.company || f.kind !== 'all')

export const orgKind = (c: ULCompany) => (c.is_platform ? 'platform' : c.company_type || 'customer')

/** The state of a login. `reset` holds the people whose password was reset just now. */
export function loginStatus(u: ULUser, reset: ReadonlySet<string>): Status {
  if (u.removed_at) return 'removed'
  if (!u.is_active) return 'inactive'
  return u.must_change_password || reset.has(u.id) ? 'temp' : 'active'
}

/** The people of each organization: users first, then those who wait for a login. */
export function rowsByCompany(
  users: ULUser[],
  invites: ULInvite[],
  departments: { id: string; name: string }[],
  reset: ReadonlySet<string>,
): Map<string, Row[]> {
  const names = new Map(departments.map(d => [d.id, d.name]))
  const rows: Row[] = [
    ...users.map(u => ({
      ...{
        id: u.id,
        name: u.full_name,
        login: u.username || u.email || '',
        email: u.email || '',
        companyId: u.tenant_id,
      },
      ...{ role: u.portal_role, department: (u.department_id && names.get(u.department_id)) || '' },
      ...{ status: loginStatus(u, reset), user: u },
    })),
    ...invites.map(i => ({
      ...{
        id: i.id,
        name: i.full_name,
        login: i.username || i.email || '',
        email: i.email || '',
        companyId: i.organization_id,
      },
      ...{ role: i.portal_role, department: '', status: 'awaiting' as const, user: null },
    })),
  ]
  const map = new Map<string, Row[]>()
  for (const r of rows) {
    const list = map.get(r.companyId)
    if (list) list.push(r)
    else map.set(r.companyId, [r])
  }
  return map
}

function matches(r: Row, orgName: string, f: Filters): boolean {
  if (f.role && r.role !== f.role) return false
  if (f.status && r.status !== f.status) return false
  const words = [r.name, r.login, r.email, r.department, r.role ? ROLE_LABELS[r.role] : ''].join(' ')
  const wanted = f.q.trim().toLowerCase()
  return words.toLowerCase().includes(wanted) || orgName.toLowerCase().includes(wanted)
}

/** The organizations and people that are shown. An organization without people stays, unless people are searched for. */
export function shownGroups(companies: ULCompany[], rows: Map<string, Row[]>, f: Filters) {
  return companies
    .filter(c => (f.kind === 'all' || orgKind(c) === f.kind) && (!f.company || c.id === f.company))
    .map(c => ({ c, rows: (rows.get(c.id) || []).filter(r => matches(r, c.name, f)) }))
    .filter(g => g.rows.length > 0 || (!f.q.trim() && !f.role && !f.status))
}

/** Links from the search of the portal: ?q=text, ?company=<id>, ?user=<id>, ?status=<status>. */
export function filtersOfLink(search: string, users: ULUser[]): { filters: Filters; user: string } {
  const p = new URLSearchParams(search)
  const status = p.get('status') || ''
  const user = p.get('user') || ''
  return {
    user,
    filters: {
      ...NO_FILTERS,
      q: p.get('q') || '',
      status: Object.hasOwn(STATUS_LABELS, status) ? (status as Status) : '',
      company: users.find(u => u.id === user)?.tenant_id || p.get('company') || '',
    },
  }
}

/** Somebody at work in a customer, below the director. */
const mayRise = (c: ULCompany, u: ULUser) =>
  c.company_type === 'customer' &&
  u.is_active !== false &&
  !isPlatformRole(u.portal_role) &&
  u.portal_role !== 'logistics_director'

/** The buttons of a user on this list. */
export function loginRights(viewer: { id: string; role: Role | null }, c: ULCompany, u: ULUser) {
  const platform = isPlatformRole(viewer.role)
  const here = !u.is_protected && !u.removed_at
  const seat = here && mayRise(c, u)
  return {
    makeManager: seat && platform && u.portal_role !== 'logistics_manager',
    makeDirector: seat && viewer.role === 'super_admin',
    resetPassword: here && u.portal_role === 'logistics_manager' && u.id !== viewer.id && !!u.username,
  }
}
