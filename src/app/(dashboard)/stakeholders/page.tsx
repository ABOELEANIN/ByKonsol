import { redirect } from 'next/navigation'
import { getMe } from '@/lib/me'
import { createClient } from '@/lib/supabase/server'
import PartnersClient from './PartnersClient'

// Partners = this tenant's relationships with shared organisations (scalable structure, Dec 2026).
// The previous Master Data version (StakeholdersClient.tsx) is kept in the code base as a fallback but no longer rendered.
export default async function StakeholdersPage(props: { searchParams?: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams;
  const me = await getMe()
  if (!me) redirect('/login')
  const supabase = await createClient()
  const [{ data: canView }, { data: canEdit }] = await Promise.all([
    supabase.rpc('fn_has_perm', { p_perm: 'partners.view' }),
    supabase.rpc('fn_has_perm', { p_perm: 'partners.edit' }),
  ])
  if (!canView) redirect('/home')
  return <PartnersClient companyName={me.company_name} tenantId={me.tenant_id} isPlatformAdmin={me.isPlatformAdmin} canEdit={!!canEdit} initialQ={searchParams?.q} />
}
