import { redirect } from 'next/navigation'
import { RequestsClient } from '@/features/requests'
import { getMe } from '@/infra/session/me'

export default async function PurchaseRequestsPage() {
  if (!(await getMe())) redirect('/login')
  return <RequestsClient />
}
