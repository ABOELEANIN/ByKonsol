import { redirect } from 'next/navigation'
import { getMe } from '@/lib/me'
import OrganisationClient from './OrganisationClient'

export default async function OrganisationPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin && me.portal_role !== 'logistics_manager' && me.portal_role !== 'stakeholder_admin')
    redirect('/home')
  return (
    <OrganisationClient
      myCompanyId={me.tenant_id}
      myCompanyName={me.company_name}
      myCompanyType={me.company_type}
      isPlatformAdmin={me.isPlatformAdmin}
      isSuperAdmin={me.isSuperAdmin}
      viewerRole={me.portal_role as any}
      viewerId={me.id}
    />
  )
}
