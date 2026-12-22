import { cache } from 'react'
import { createClient } from '@/infra/supabase/server'
import { companyRows } from '@/infra/session/companies'

export type PortalRole = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'

interface Me {
  id: string
  email: string
  full_name: string
  username: string | null
  tenant_id: string
  company_name: string
  company_type: 'client' | 'stakeholder'
  portal_role: PortalRole | null
  department_id: string | null
  must_change_password: boolean
  isPlatformAdmin: boolean
  isSuperAdmin: boolean
  /** Logistics Director (several client companies) */
  isDirector?: boolean
  /** Portal admin acting as a Portal Client's Logistics Manager: shown that manager's pages */
  actingAsManager?: boolean
  /** May open the process builder (processes, phases, steps, flow, step assignment, process map).
   *  Only a Portal Super Admin or Portal Admin, also while acting as a client's Logistics Manager.
   *  Portal Clients, their users and Logistics Directors never may (owner rule 21 Dec 2026;
   *  the database enforces the same rule in public.fn_can_build_processes). */
  canBuildProcesses: boolean
  /** Portal admin acting as a partner company's External Admin */
  actingAsExternal?: boolean
  /** Portal admin acting as an internal user of a company */
  actingAsInternal?: boolean
}

export const ROLE_LABELS: Record<PortalRole, string> = {
  ...{ logistics_director: 'LOGISTICS DIRECTOR' },
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}

/** The signed-in user's portal profile, or null if not signed in / not provisioned.
 *  Asked once per server request (React cache): the layout and the page share one answer instead of each
 *  reading users, companies and act-as sessions again (21 Dec 2026). */
export const getMe = cache(loadMe)
async function loadMe(): Promise<Me | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('users')
    .select('id, email, full_name, username, tenant_id, portal_role, department_id, must_change_password')
    .eq('id', user.id)
    .maybeSingle()
  if (!data) return null
  const { data: t } = (await companyRows(supabase, [data.tenant_id]).select('name, company_type').maybeSingle()) as {
    data: { name: string | null; company_type: string | null } | null
  }
  const role = data.portal_role as PortalRole | null
  const out: Me = {
    id: data.id as string,
    email: String(data.email || ''),
    full_name: data.full_name as string,
    username: (data.username as string) || null,
    tenant_id: data.tenant_id as string,
    company_name: t?.name || '',
    company_type: (t?.company_type || 'client') as 'client' | 'stakeholder',
    portal_role: role,
    department_id: (data.department_id as string) || null,
    must_change_password: !!data.must_change_password,
    isPlatformAdmin: role === 'super_admin' || role === 'portal_admin',
    isSuperAdmin: role === 'super_admin',
    isDirector: (role as string) === 'logistics_director',
    canBuildProcesses: role === 'super_admin' || role === 'portal_admin',
  }
  // Only these roles can act as somebody else. The four questions below do not depend on each other, so they are
  // asked at the same moment: asking one after the other made every page wait for four trips to the database.
  const mayActAs = ['super_admin', 'portal_admin', 'logistics_manager', 'logistics_director'].includes(role as string)
  const [aal, internal, external, manager] = await Promise.all([
    out.isPlatformAdmin ? supabase.rpc('fn_aal2_ok') : null,
    mayActAs ? supabase.rpc('fn_act_as_internal_me') : null,
    mayActAs
      ? supabase
          .from('act_as_sessions')
          .select('party_company_id')
          .eq('user_id', user.id)
          .eq('as_admin', true)
          .is('ended_at', null)
          .gt('started_at', new Date(Date.now() - 2 * 3600 * 1000).toISOString())
          .maybeSingle()
      : null,
    out.isPlatformAdmin || out.isDirector
      ? supabase
          .from('act_as_manager_sessions')
          .select('client_id')
          .eq('user_id', user.id)
          .is('ended_at', null)
          .maybeSingle()
      : null,
  ])
  // 2FA gate: after the grace deadline (see public.fn_aal2_ok), a platform admin whose
  // session is not aal2 is no longer treated as an admin by the server. During the grace
  // window fn_aal2_ok returns true, so this is a no-op until then.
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
      company_name?: string
      portal_role: PortalRole | null
      department_id?: string | null
    } | null
    if (x && x.id) {
      return {
        ...out,
        full_name: x.full_name || out.full_name,
        username: x.username ?? out.username,
        tenant_id: x.tenant_id,
        company_name: x.company_name || '',
        company_type: 'client',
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
    const pid = external?.data?.party_company_id as string | undefined
    if (pid) {
      const { data: pc } = await companyRows(supabase, [pid]).select('name').maybeSingle()
      return {
        ...out,
        department_id: null,
        tenant_id: pid,
        company_name: pc?.name || '',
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
    const cid = manager?.data?.client_id as string | undefined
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
        company_name: co?.name || '',
        company_type: 'client',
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
