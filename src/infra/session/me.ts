import { cache } from 'react'
import { getSignedIn } from '@/infra/session/user'
import { companyRows } from '@/infra/session/companies'
import { allNeeded, needed } from '@/shared/lib/answers'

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
}

/** The signed-in user's portal profile, or null if not signed in / not provisioned.
 *  Asked once per server request (React cache): the layout and the page share one answer instead of each
 *  reading users, companies and act-as sessions again (21 Dec 2026). */
export const getMe = cache(loadMe)
async function loadMe(): Promise<Me | null> {
  const { supabase, user } = await getSignedIn()
  if (!user) return null
  // Who this is and as whom they act must be known: without an answer there is no page, instead of one with other rights
  const data = needed(
    await supabase
      .from('users')
      .select('id, email, full_name, username, tenant_id, portal_role, department_id, must_change_password')
      .eq('id', user.id)
      .maybeSingle(),
  )
  if (!data) return null
  const role = data.portal_role as PortalRole | null
  const out: Me = {
    id: data.id as string,
    email: String(data.email || ''),
    full_name: data.full_name as string,
    username: (data.username as string) || null,
    tenant_id: data.tenant_id as string,
    organization_name: '',
    company_type: 'customer',
    portal_role: role,
    department_id: (data.department_id as string) || null,
    must_change_password: !!data.must_change_password,
    isPlatformAdmin: role === 'super_admin' || role === 'portal_admin',
    isSuperAdmin: role === 'super_admin',
    isDirector: (role as string) === 'logistics_director',
    canBuildProcesses: role === 'super_admin' || role === 'portal_admin',
  }
  // Only these roles can act as somebody else. The questions below do not depend on each other, so they are
  // asked at the same moment: asking one after the other made every page wait for five trips to the database.
  const mayActAs = ['super_admin', 'portal_admin', 'logistics_manager', 'logistics_director'].includes(role as string)
  const [org, aal, internal, external, manager] = await Promise.all([
    companyRows(supabase, [data.tenant_id]).select('name, company_type').maybeSingle(),
    out.isPlatformAdmin ? supabase.rpc('fn_aal2_ok') : null,
    mayActAs ? supabase.rpc('fn_act_as_internal_me') : null,
    mayActAs
      ? supabase
          .from('act_as_sessions')
          .select('party_organization_id')
          .eq('user_id', user.id)
          .eq('as_admin', true)
          .is('ended_at', null)
          .gt('started_at', new Date(Date.now() - 2 * 3600 * 1000).toISOString())
          .maybeSingle()
      : null,
    out.isPlatformAdmin || out.isDirector
      ? supabase
          .from('act_as_manager_sessions')
          .select('customer_id')
          .eq('user_id', user.id)
          .is('ended_at', null)
          .maybeSingle()
      : null,
  ])
  allNeeded(aal, internal, external, manager)
  out.organization_name = org.data?.name || ''
  out.company_type = (org.data?.company_type || 'customer') as 'customer' | 'stakeholder'
  // 2FA gate (public.fn_aal2_ok): an admin whose sign-in was not confirmed with the code of an
  // authenticator app is not treated as an admin by the server.
  if (out.isPlatformAdmin) {
    if (aal?.data === false) {
      out.isPlatformAdmin = false
      out.isSuperAdmin = false
      out.canBuildProcesses = false
    }
  }
  if (mayActAs) {
    const x = (internal?.data ?? null) as {
      id?: string
      full_name?: string
      username?: string | null
      tenant_id: string
      organization_name?: string
      portal_role: PortalRole | null
      department_id?: string | null
    } | null
    if (x && x.id) {
      return {
        ...out,
        full_name: x.full_name || out.full_name,
        username: x.username ?? out.username,
        tenant_id: x.tenant_id,
        organization_name: x.organization_name || '',
        company_type: 'customer',
        portal_role: x.portal_role,
        department_id: x.department_id || null,
        isPlatformAdmin: false,
        isSuperAdmin: false,
        isDirector: false,
        canBuildProcesses: false,
        actingAsInternal: true,
      } as Me
    }
  }
  if (mayActAs) {
    const pid = external?.data?.party_organization_id as string | undefined
    if (pid) {
      const { data: pc } = await companyRows(supabase, [pid]).select('name').maybeSingle()
      return {
        ...out,
        department_id: null,
        tenant_id: pid,
        organization_name: pc?.name || '',
        company_type: 'stakeholder',
        portal_role: 'stakeholder_admin',
        isPlatformAdmin: false,
        isSuperAdmin: false,
        actingAsExternal: true,
        isDirector: false,
        canBuildProcesses: false,
      }
    }
  }
  if (out.isPlatformAdmin || (role as string) === 'logistics_director') {
    const cid = manager?.data?.customer_id as string | undefined
    if (cid) {
      const [{ data: co }, { data: lm }] = await Promise.all([
        companyRows(supabase, [cid]).select('name').maybeSingle(),
        supabase
          .from('users')
          .select('full_name, username')
          .eq('tenant_id', cid)
          .eq('portal_role', 'logistics_manager')
          .eq('is_active', true)
          .order('full_name')
          .limit(1)
          .maybeSingle(),
      ])
      return {
        ...out,
        full_name: lm?.full_name || out.full_name,
        username: lm?.username ?? out.username,
        department_id: null,
        tenant_id: cid,
        organization_name: co?.name || '',
        company_type: 'customer',
        portal_role: 'logistics_manager',
        isPlatformAdmin: false,
        isSuperAdmin: false,
        actingAsManager: true,
        isDirector: false,
        // a real Portal Super Admin / Portal Admin keeps the builder; a Logistics Director does not
        canBuildProcesses: out.canBuildProcesses,
      }
    }
  }
  return out
}

export { usernameToEmail } from '@/infra/session/login'
