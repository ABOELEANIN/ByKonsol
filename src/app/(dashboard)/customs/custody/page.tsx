import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { CustodyClient } from '@/features/customs/custody'

export const dynamic = 'force-dynamic'

// CUSTODY & DUTY RECOVERY (20 Dec 2026): customs custody of imported lots (temporary admission, drawback, free / economic zone),
// loss rules per scheme, and frozen export consumption. Logistics Manager and admins only; the database checks every call.
export default async function CustodyPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const ok =
    me.isPlatformAdmin ||
    me.portal_role === 'logistics_manager' ||
    me.portal_role === 'portal_admin' ||
    me.portal_role === 'super_admin'
  if (!ok) {
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 560,
          lineHeight: 1.6,
        }}
      >
        This page is for the Logistics Manager and admins.
      </div>
    )
  }
  return <CustodyClient companyName={me.organization_name} />
}
