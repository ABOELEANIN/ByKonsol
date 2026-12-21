import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { AssignmentsClient } from '@/features/flows/assignments'

export default async function AssignmentsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin && !me.actingAsManager) redirect('/home')
  return <AssignmentsClient myCompanyId={me.tenant_id} isPlatformAdmin={me.isPlatformAdmin} />
}
