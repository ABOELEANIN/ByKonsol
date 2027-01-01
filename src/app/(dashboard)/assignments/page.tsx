import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { AssignmentsClient } from '@/features/flows/assignments'

export default async function AssignmentsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.canBuildProcesses) redirect('/home')
  return <AssignmentsClient myCompanyId={me.tenant_id} isPlatformAdmin={me.isPlatformAdmin} />
}
