'use client'
import { createClient } from '@/infra/supabase/client'

let cached: string | null = null

/** Tenant (company) of the signed-in user — replaces the old hardcoded ByKonsol tenant. */
export async function getTenantId(): Promise<string> {
  if (cached) return cached
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not signed in')
  const { data } = await supabase.from('users').select('tenant_id').eq('id', user.id).maybeSingle()
  if (!data?.tenant_id) throw new Error('Your account is not linked to an organization')
  cached = data.tenant_id as string
  return cached
}
