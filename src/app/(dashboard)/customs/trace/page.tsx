import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { TraceClient } from '@/features/trace'

export const dynamic = 'force-dynamic'

// MATERIAL TRACE: the way of a lot from its purchase order to the books, and of an export back to its materials.
// For the same people as CUSTOMS; the database checks every call.
export default async function TracePage() {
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
  return <TraceClient />
}
