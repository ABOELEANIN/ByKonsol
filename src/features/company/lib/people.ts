// The people of an organization: who may do what with whom, and how the lists name and sort them.
// The database checks every action again; these rules only decide which buttons are shown.
import { ROLE_LABELS } from '@/shared/lib/roleLabel'

export type Role = keyof typeof ROLE_LABELS
export type CompanyType = 'customer' | 'stakeholder'
export type Item = { id: string; name: string }

export interface Person {
  id: string
  full_name: string
  username: string | null
  email: string
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  phone: string | null
  portal_role: Role | null
  department_id: string | null
  manager_id: string | null
  function_ids: string[] | null
  is_active: boolean
  is_protected: boolean
  removed_at: string | null
}
export interface Invite {
  id: string
  full_name: string
  username: string | null
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  portal_role: Role
  department_id: string | null
  accepted_at: string | null
}

/** Who looks at the people, and of which organization. */
export interface Viewer {
  id: string
  role: Role | null
  companyType: CompanyType
  /** the viewer manages this organization (their own) */
  ownCompany: boolean
}

export const isPlatformRole = (role: Role | null) => role === 'super_admin' || role === 'portal_admin'

/** A user is "internal" in the viewer's own organization and "external" in another one. */
export const roleName = (role: Role, internal: boolean) =>
  role === 'stakeholder_user' && !internal ? 'EXTERNAL USER' : ROLE_LABELS[role]

/** The roles that this viewer can hand out here. */
export function grantableRoles({ role, companyType }: Pick<Viewer, 'role' | 'companyType'>): Role[] {
  const customer = companyType === 'customer'
  if (role === 'stakeholder_admin') return ['stakeholder_user']
  if (role !== 'logistics_manager' && !isPlatformRole(role)) return []
  if (!customer) return ['stakeholder_admin', 'stakeholder_user']
  if (role === 'super_admin') return ['logistics_manager', 'logistics_director', 'stakeholder_user', 'portal_admin']
  return role === 'portal_admin' ? ['logistics_manager', 'stakeholder_user'] : ['stakeholder_user']
}

/** The roles a person can be switched to here. Logistics Manager is not one of them: that goes through MAKE LM. */
export function editableRoles({ role, companyType }: Pick<Viewer, 'role' | 'companyType'>, p: Person): Role[] {
  const base: Role[] = companyType === 'customer' ? ['stakeholder_user'] : ['stakeholder_admin', 'stakeholder_user']
  if (companyType === 'customer' && (role === 'super_admin' || p.portal_role === 'portal_admin'))
    base.push('portal_admin')
  if (companyType === 'customer' && role === 'super_admin') base.push('logistics_director')
  if (p.portal_role && !base.includes(p.portal_role)) base.unshift(p.portal_role)
  return base
}

/** A manager manages the people of their own organization; a Portal Admin manages everyone's. */
export function canManage(v: Viewer, p: Person): boolean {
  if (p.is_protected || p.id === v.id) return false
  if (isPlatformRole(v.role)) return true
  if (!v.ownCompany) return false
  return (
    p.portal_role === 'stakeholder_user' || (v.role === 'logistics_manager' && p.portal_role === 'stakeholder_admin')
  )
}

/** Who can be made a manager or director: an active person of a customer, whose account is not protected. */
const canRise = (v: Viewer, p: Person) =>
  v.companyType === 'customer' && !p.is_protected && p.is_active && !p.removed_at

/** Portal admins reset Logistics Managers; a Logistics Manager resets Internal Users of their own organization. */
function canReset(v: Viewer, p: Person) {
  if (p.removed_at || p.is_protected || p.id === v.id || !p.username) return false
  if (p.portal_role === 'logistics_manager') return isPlatformRole(v.role)
  return p.portal_role === 'stakeholder_user' && v.role === 'logistics_manager' && v.ownCompany
}

/** Which higher role the viewer may give. */
function raises(v: Viewer, p: Person) {
  const rise = canRise(v, p)
  return {
    makeManager: isPlatformRole(v.role) && rise && p.portal_role !== 'logistics_manager',
    makeDirector:
      v.role === 'super_admin' && rise && !['logistics_director', 'portal_admin'].includes(p.portal_role || ''),
  }
}

/** What the viewer may do with one person. */
export function personRights(v: Viewer, p: Person) {
  const platform = isPlatformRole(v.role)
  const here = !p.removed_at
  const manage = here && canManage(v, p)
  const open = here && !p.is_protected
  return {
    /** departments, functions and manager */
    change: manage || (platform && open),
    edit: manage || (p.id === v.id && open),
    switchOff: manage,
    remove: manage,
    restore: platform && !here,
    ...raises(v, p),
    resetPassword: canReset(v, p),
  }
}

/** Who may create the login of an invited person, and take the invitation away. */
export function inviteRights(v: Viewer, i: Pick<Invite, 'portal_role'>) {
  const platform = isPlatformRole(v.role)
  const login =
    platform ||
    (v.role === 'logistics_manager' && i.portal_role !== 'logistics_manager') ||
    (v.role === 'stakeholder_admin' && i.portal_role === 'stakeholder_user')
  return { login, remove: login && (platform || v.ownCompany) }
}

/** Who can be someone's manager: active people of the same organization, not themselves. */
export const managerOptions = (people: Person[], selfId?: string) =>
  people.filter(x => x.id !== selfId && x.is_active && !x.removed_at).map(x => ({ value: x.id, label: x.full_name }))

/** The name of a manager. No manager means that the person is at the top of the chain; one that is not in the list does not. */
export function managerName(people: Person[], id: string | null) {
  if (!id) return 'Top Management'
  const m = people.find(x => x.id === id)
  return m ? `${m.full_name}${m.removed_at ? ' (removed)' : ''}` : 'Not known'
}

/** The name a person signs in with: people without a username of their own have their e-mail address. */
export const signsInAs = (p: Pick<Person, 'username' | 'email'>) => p.username || p.email || ''

/** The form of a person as it opens. */
export const personForm = (p: Person): Record<string, string> => ({
  full_name: p.full_name,
  id_type: p.passport_number && !p.national_id ? 'PASSPORT' : 'NID',
  id_country: p.nationality || 'EG',
  id_number: p.national_id || p.passport_number || '',
  phone: p.phone || '',
  username: signsInAs(p),
  portal_role: p.portal_role || '',
  manager_id: p.manager_id || '',
})

export const sameIds = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join()

/** The departments of each person. */
export function departmentsByPerson(rows: { user_id: string; department_id: string }[]) {
  const map: Record<string, string[]> = {}
  for (const r of rows) (map[r.user_id] ||= []).push(r.department_id)
  return map
}

export type SortKey = 'name' | 'username' | 'role' | 'departments' | 'functions' | 'manager' | 'status'
export type Sort = { key: SortKey; dir: 'asc' | 'desc' }

/** Another column starts at A; the same column turns around. */
export const nextSort = (now: Sort, key: SortKey): Sort => ({
  key,
  dir: now.key === key && now.dir === 'asc' ? 'desc' : 'asc',
})

/** Sorts by a text per person; people with the same text stand by name. */
export function sortPeople(people: Person[], valueOf: (p: Person) => string, dir: Sort['dir']): Person[] {
  return [...people].sort((a, b) => {
    const c = valueOf(a).localeCompare(valueOf(b), undefined, { sensitivity: 'base', numeric: true })
    return (dir === 'asc' ? c : -c) || a.full_name.localeCompare(b.full_name)
  })
}

/** The heading of a list with its number; without the number when the list could not be read */
export const counted = (title: string, n: number, why: string) => (why ? title : `${title} · ${n}`)
