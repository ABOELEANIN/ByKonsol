import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { IdaClient } from '@/features/development'

export const dynamic = 'force-dynamic'

// INDUSTRIAL DEVELOPMENT AUTHORITY: licences, products, capacity, import requirements and local content.
// For the same people as CUSTODY & DUTY RECOVERY; the database checks every call.
export default async function IdaPage() {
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
  return <IdaClient />
}
