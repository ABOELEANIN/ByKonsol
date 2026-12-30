import { cache } from 'react'
import type { Db } from '@/infra/supabase/types'
import { getSignedIn } from '@/infra/session/user'
import { companyRows } from '@/infra/session/companies'
import type { Work } from '@/infra/session/work'
import { allNeeded, needed, recordOf } from '@/shared/lib/answers'

export type PortalRole = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'

interface Me {
  id: string
  email: string
  full_name: string
  username: string | null
  tenant_id: string
  organization_name: string
  company_type: 'customer' | 'stakeholder'
  portal_role: PortalRole | null
  department_id: string | null
  must_change_password: boolean
  isPlatformAdmin: boolean
  isSuperAdmin: boolean
  /** Logistics Director (several Portal Customers) */
  isDirector?: boolean
  /** Portal Super Admin acting as Portal Admin: without what only a Super Admin may do */
  actingAsPortalAdmin?: boolean
  /** Portal admin acting as a Portal Customer's Logistics Manager: shown that manager's pages */
  actingAsManager?: boolean
  /** May open the process builder (processes, phases, steps, flow, step assignment, process map).
   *  Only a Portal Super Admin or Portal Admin, also while acting as a Portal Customer's Logistics Manager.
   *  Portal Customers, their users and Logistics Directors never may (owner rule 21 Dec 2026;
   *  the database enforces the same rule in public.fn_can_build_processes). */
  canBuildProcesses: boolean
  /** Portal admin acting as a partner company's External Admin */
  actingAsExternal?: boolean
  /** Portal admin acting as an internal user of a company */
  actingAsInternal?: boolean
  /** What the work roles of an internal user open (ops.work_role_grant), also of the one as whom somebody acts */
  work?: Work
  /** The portals of an external organization that is a service provider (docs/adr/0079): FFWD, TRKR, BRKR */
  provider?: string[]
}

/** My MAP is only for the Logistics Manager, the Logistics Director and the portal admins, as whom somebody acts now
 *  (owner rule 25 Dec 2026; the database enforces the same rule in public.fn_may_use_my_map). */
export const mayUseMyMap = (me: Pick<Me, 'portal_role' | 'isDirector'>) =>
  !!me.isDirector || ['super_admin', 'portal_admin', 'logistics_manager'].includes(me.portal_role || '')

/** The page of a whole shipping request is only for the same four, as whom somebody acts now (owner rule 29 Dec 2026).
 *  Everybody else works on a request under its line in SHIPMENTS. */
export const mayOpenWholeRequest = (me: Pick<Me, 'portal_role' | 'isDirector'> | null) => !!me && mayUseMyMap(me)

/** The signed-in user's portal profile, or null if not signed in / not provisioned.
 *  Asked once per server request (React cache): the layout and the page share one answer instead of each
 *  reading users, companies and act-as sessions again (21 Dec 2026). */
export const getMe = cache(async (): Promise<Me | null> => {
  const { supabase, user } = await getSignedIn()
  const me = user && (await loadMe(supabase, user))
  // as whom somebody acts now is known only here, so this one question comes after the others
  if (me?.company_type !== 'stakeholder') return me
  return { ...me, provider: needed(await supabase.rpc('fn_my_provider_kinds')) ?? [] }
})
async function loadMe(supabase: Db, user: { id: string }): Promise<Me | null> {
  // Who this is and as whom they act must be known: without an answer there is no page, instead of one with other rights
  const data = needed(
    await supabase
      .from('users')
      .select('id, email, full_name, username, tenant_id, portal_role, department_id, must_change_password')
      .eq('id', user.id)
      .maybeSingle(),
  )
  if (!data) return null
  const is = rolesOf(data.portal_role)
  const [org, aal, internal, external, manager, work, asAdmin] = await askRoles(supabase, user.id, data.tenant_id, is)
  allNeeded(aal, internal, external, manager, work, asAdmin)
  // 2FA gate (public.fn_aal2_ok): an admin whose sign-in was not confirmed with the code of an
  // authenticator app is not treated as an admin by the server.
  const confirmedAdmin = is.isAdmin && aal?.data !== false
  const own = { ...meOf(data, org.data, confirmedAdmin), work: workOf(work) }
  const me = asPortalAdmin(own, asAdmin)
  const mayManage = confirmedAdmin || is.isDirector
  return actingAs(
    supabase,
    me,
    internal?.data as InternalPerson | null,
    external?.data,
    mayManage ? manager?.data : null,
  )
}

const workOf = (answer: { data: unknown } | null) => recordOf<Work>(answer?.data) ?? {}

function rolesOf(role: string | null) {
  const one = (...of: string[]) => of.includes(role ?? '')
  const isAdmin = one('super_admin', 'portal_admin')
  const isDirector = one('logistics_director')
  const mayActAs = isAdmin || isDirector || one('logistics_manager')
  return {
    isAdmin,
    isSuperAdmin: one('super_admin'),
    isDirector,
    mayActAs,
    mayWork: mayActAs || one('stakeholder_user'),
  }
}

/** The person themselves, or the one as whom they act now. */
async function actingAs(
  supabase: Db,
  me: Me,
  person?: InternalPerson | null,
  external?: { party_organization_id: string | null } | null,
  manager?: { customer_id: string } | null,
): Promise<Me | null> {
  if (person?.id) return asInternal(me, person)
  if (external?.party_organization_id) return asExternal(supabase, me, external.party_organization_id)
  if (manager?.customer_id) return asManager(supabase, me, manager.customer_id)
  return me
}

type Row = {
  id: string
  email: string | null
  full_name: string
  username: string | null
  tenant_id: string
  portal_role: string | null
  department_id: string | null
  must_change_password: boolean | null
}
/** The person as they signed in, before acting as somebody else. */
function meOf(row: Row, org: { name: string | null; company_type: string | null } | null, admin: boolean): Me {
  return {
    id: row.id,
    email: row.email || '',
    full_name: row.full_name,
    username: row.username || null,
    tenant_id: row.tenant_id,
    organization_name: org?.name || '',
    company_type: org?.company_type === 'stakeholder' ? 'stakeholder' : 'customer',
    portal_role: row.portal_role as PortalRole | null,
    department_id: row.department_id || null,
    must_change_password: !!row.must_change_password,
    isPlatformAdmin: admin,
    isSuperAdmin: admin && row.portal_role === 'super_admin',
    isDirector: row.portal_role === 'logistics_director',
    canBuildProcesses: admin,
  }
}

/** The organization of the person, whether the second step of the sign-in was done, and as whom they act now.
 *  Only some roles can act as somebody else. The questions do not depend on each other, so they are asked at the
 *  same moment: asking one after the other made every page wait for five trips to the database. */
function askRoles(supabase: Db, userId: string, tenantId: string, is: ReturnType<typeof rolesOf>) {
  return Promise.all([
    companyRows(supabase, [tenantId]).select('name, company_type').maybeSingle(),
    is.isAdmin ? supabase.rpc('fn_aal2_ok') : null,
    is.mayActAs ? supabase.rpc('fn_act_as_internal_me') : null,
    is.mayActAs
      ? supabase
          .from('act_as_sessions')
          .select('party_organization_id')
          .eq('user_id', userId)
          .eq('as_admin', true)
          .is('ended_at', null)
          .gt('started_at', new Date(Date.now() - 2 * 3600 * 1000).toISOString())
          .maybeSingle()
      : null,
    is.isAdmin || is.isDirector
      ? supabase
          .from('act_as_manager_sessions')
          .select('customer_id')
          .eq('user_id', userId)
          .is('ended_at', null)
          .gt('started_at', new Date(Date.now() - 2 * 3600 * 1000).toISOString())
          .maybeSingle()
      : null,
    // of the person as whom somebody acts, when they do
    is.mayWork ? supabase.rpc('fn_my_work') : null,
    askAsPortalAdmin(supabase, is.isSuperAdmin),
  ])
}

const askAsPortalAdmin = (supabase: Db, isSuperAdmin: boolean) =>
  isSuperAdmin ? supabase.rpc('fn_acting_portal_admin') : null

/** What nobody keeps while they act as somebody else. */
const NO_ADMIN = { isPlatformAdmin: false, isSuperAdmin: false, isDirector: false, canBuildProcesses: false }

const asPortalAdmin = (me: Me, answer: { data: boolean | null } | null): Me =>
  answer?.data ? { ...me, portal_role: 'portal_admin', isSuperAdmin: false, actingAsPortalAdmin: true } : me

type InternalPerson = {
  id?: string
  full_name?: string
  username?: string | null
  tenant_id: string
  organization_name?: string
  portal_role: PortalRole | null
  department_id?: string | null
}
const asInternal = (me: Me, person: InternalPerson): Me => ({
  ...me,
  ...NO_ADMIN,
  full_name: person.full_name || me.full_name,
  username: person.username ?? me.username,
  tenant_id: person.tenant_id,
  organization_name: person.organization_name || '',
  company_type: 'customer',
  portal_role: person.portal_role,
  department_id: person.department_id || null,
  actingAsInternal: true,
})

async function asExternal(supabase: Db, me: Me, party: string): Promise<Me> {
  const { data: company } = await companyRows(supabase, [party]).select('name').maybeSingle()
  return {
    ...me,
    ...NO_ADMIN,
    department_id: null,
    tenant_id: party,
    organization_name: company?.name || '',
    company_type: 'stakeholder',
    portal_role: 'stakeholder_admin',
    actingAsExternal: true,
  }
}

async function asManager(supabase: Db, me: Me, customer: string): Promise<Me> {
  const [{ data: company }, { data: manager }] = await Promise.all([
    companyRows(supabase, [customer]).select('name').maybeSingle(),
    supabase
      .from('users')
      .select('full_name, username')
      .eq('tenant_id', customer)
      .eq('portal_role', 'logistics_manager')
      .eq('is_active', true)
      .order('full_name')
      .limit(1)
      .maybeSingle(),
  ])
  return {
    ...me,
    ...NO_ADMIN,
    full_name: manager?.full_name || me.full_name,
    username: manager?.username ?? me.username,
    department_id: null,
    tenant_id: customer,
    organization_name: company?.name || '',
    company_type: 'customer',
    portal_role: 'logistics_manager',
    actingAsManager: true,
    // a real Portal Super Admin / Portal Admin keeps the builder; a Logistics Director does not
    canBuildProcesses: me.canBuildProcesses,
  }
}

export { usernameToEmail } from '@/infra/session/login'
