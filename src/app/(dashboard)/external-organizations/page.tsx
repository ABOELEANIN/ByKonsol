import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { PartnersClient } from '@/features/partners'
import { hasPerm } from '@/shared/data/access'

// Partners = this tenant's relationships with shared organisations (scalable structure, Dec 2026).
export default async function StakeholdersPage(props: { searchParams?: Promise<{ q?: string }> }) {
  const searchParams = await props.searchParams
  const me = await getMe()
  if (!me) redirect('/login')
  const supabase = await createClient()
  const [{ data: canView }, { data: canEdit }] = await Promise.all([
    hasPerm(supabase, 'partners.view'),
    hasPerm(supabase, 'partners.edit'),
  ])
  if (!canView) redirect('/home')
  return (
    <PartnersClient
      companyName={me.organization_name}
      tenantId={me.tenant_id}
      isPlatformAdmin={me.isPlatformAdmin}
      canEdit={!!canEdit}
      initialQ={searchParams?.q}
    />
  )
}
