import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { OrganisationClient } from '@/features/company'

export default async function OrganisationPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin && me.portal_role !== 'logistics_manager' && me.portal_role !== 'stakeholder_admin')
    redirect('/home')
  return (
    <OrganisationClient
      myCompanyId={me.tenant_id}
      myCompanyName={me.organization_name}
      myCompanyType={me.company_type}
      isPlatformAdmin={me.isPlatformAdmin}
      isSuperAdmin={me.isSuperAdmin}
      viewerRole={me.portal_role}
      viewerId={me.id}
    />
  )
}
