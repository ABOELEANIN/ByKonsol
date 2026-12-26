import { redirect } from 'next/navigation'
import { ApprovedClient } from '@/features/orders/approved'
import { getMe } from '@/infra/session/me'

export default async function ApprovedOrdersPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const isManager = !!me.isPlatformAdmin || ['logistics_manager', 'stakeholder_admin'].includes(me.portal_role || '')
  return <ApprovedClient isManager={isManager} />
}
