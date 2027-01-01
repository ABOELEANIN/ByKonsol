import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { CompaniesClient } from '@/features/company/companies'

export default async function OrganizationsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin) redirect('/home')
  return <CompaniesClient viewerId={me.id} viewerRole={me.portal_role} />
}
