import { redirect } from '@/infra/http/open'
import { ContractsClient } from '@/features/contracts'
import { getMe } from '@/infra/session/me'

export default async function TariffsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (me.portal_role !== 'logistics_manager' && !me.isPlatformAdmin) redirect('/home')
  return <ContractsClient tenantId={me.tenant_id} isAdmin={me.isPlatformAdmin} tariffs />
}
