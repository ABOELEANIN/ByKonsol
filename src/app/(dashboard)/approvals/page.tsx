import { redirect } from '@/infra/http/open'
import { ApprovalsClient } from '@/features/approvals'
import { getMe } from '@/infra/session/me'

export default async function ApprovalsPage() {
  if (!(await getMe())) redirect('/login')
  return <ApprovalsClient />
}
