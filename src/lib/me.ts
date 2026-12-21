import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { companyRows } from '@/lib/companies'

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
  /** Portal admin acting as a partner company's External Admin */
  actingAsExternal?: boolean
}

export const ROLE_LABELS: Record<PortalRole, string> = {
  ...({ logistics_director: 'LOGISTICS DIRECTOR' } as any),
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
  const { data: t } = (await companyRows(supabase, [(data as any).tenant_id])
    .select('name, company_type')
    .maybeSingle()) as { data: any }
  const role = (data as any).portal_role as PortalRole | null
  const out: Me = {
    id: data.id as string,
    email: String((data as any).email || ''),
    full_name: (data as any).full_name as string,
    username: ((data as any).username as string) || null,
    tenant_id: (data as any).tenant_id as string,
    company_name: t?.name || '',
    company_type: (t?.company_type || 'client') as 'client' | 'stakeholder',
    portal_role: role,
    department_id: ((data as any).department_id as string) || null,
    must_change_password: !!(data as any).must_change_password,
    isPlatformAdmin: role === 'super_admin' || role === 'portal_admin',
    isSuperAdmin: role === 'super_admin',
    isDirector: (role as string) === 'logistics_director',
  }
  if (
    role === 'logistics_manager' ||
    (role as string) === 'logistics_director' ||
    role === 'super_admin' ||
    role === 'portal_admin'
  ) {
    const { data: ia } = await (supabase as any).rpc('fn_act_as_internal_me')
    const x: any = ia
    if (x && x.id) {
      return {
        ...(out as any),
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
        actingAsInternal: true,
      } as Me
    }
  }
  if (['super_admin', 'portal_admin', 'logistics_manager', 'logistics_director'].includes(role as string)) {
    const { data: ex } = await supabase
      .from('act_as_sessions')
      .select('party_company_id')
      .eq('user_id', user.id)
      .eq('as_admin', true)
      .is('ended_at', null)
      .gt('started_at', new Date(Date.now() - 2 * 3600 * 1000).toISOString())
      .maybeSingle()
    const pid = (ex as any)?.party_company_id as string | undefined
    if (pid) {
      const { data: pc } = await companyRows(supabase, [pid]).select('name').maybeSingle()
      return {
        ...out,
        department_id: null,
        tenant_id: pid,
        company_name: (pc as any)?.name || '',
        company_type: 'stakeholder',
        portal_role: 'stakeholder_admin',
        isPlatformAdmin: false,
        isSuperAdmin: false,
        actingAsExternal: true,
        isDirector: false,
      }
    }
  }
  if (out.isPlatformAdmin || (role as string) === 'logistics_director') {
    const { data: am } = await supabase
      .from('act_as_manager_sessions')
      .select('client_id')
      .eq('user_id', user.id)
      .is('ended_at', null)
      .maybeSingle()
    const cid = (am as any)?.client_id as string | undefined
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
        full_name: (lm as any)?.full_name || out.full_name,
        username: (lm as any)?.username ?? out.username,
        department_id: null,
        tenant_id: cid,
        company_name: (co as any)?.name || '',
        company_type: 'client',
        portal_role: 'logistics_manager',
        isPlatformAdmin: false,
        isSuperAdmin: false,
        actingAsManager: true,
        isDirector: false,
      }
    }
  }
  return out
}

export { usernameToEmail } from '@/lib/login'
