'use client'
import { createClient } from '@/infra/supabase/client'

/** Tenant (company) of the signed-in user — replaces the old hardcoded ByKONSOL tenant. */
export async function getTenantId(): Promise<string> {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not signed in')
  const { data, error } = await supabase.from('users').select('tenant_id').eq('id', user.id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data?.tenant_id) throw new Error('Your account is not linked to an organization')
  return data.tenant_id
}
