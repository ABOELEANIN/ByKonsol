import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { SettlementsClient } from '@/features/settlements'

export const dynamic = 'force-dynamic'

// CUSTOMS SETTLEMENTS: the duty to settle on an import line, the charge for each month and the VAT on it.
// For the same people as CUSTOMS OBLIGATIONS; the database checks every call.
export default async function SettlementsPage() {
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
  return <SettlementsClient />
}
