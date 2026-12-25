import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { AdjustmentsClient } from '@/features/adjustments'

export const dynamic = 'force-dynamic'

// LANDED COST ADJUSTMENTS: the cost of goods before and after a settlement with customs, with the report for Finance.
// For the same people as LANDED COST; the database checks every call.
export default async function CostAdjustmentsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const roles = ['logistics_manager', 'portal_admin', 'super_admin']
  if (!me.isPlatformAdmin && !roles.includes(me.portal_role || '')) {
    return (
      <div style={{ padding: '48px 32px', color: 'var(--byk-sub)', fontSize: 15, maxWidth: 560, lineHeight: 1.6 }}>
        This page is for the Logistics Manager and admins.
      </div>
    )
  }
  return <AdjustmentsClient />
}
