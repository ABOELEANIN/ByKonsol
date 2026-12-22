import { getMe } from '@/infra/session/me'
import { SpeedClient } from '@/features/admin/speed'

export const dynamic = 'force-dynamic'

// Portal Super Admin and Portal Admins only; the database function returns nothing to anyone else.
export default async function SpeedPage() {
  const me = await getMe()
  if (!me?.isPlatformAdmin) {
    return (
      <div style={{ padding: '48px 32px', fontFamily: "'Poppins',sans-serif", color: 'var(--byk-sub)', fontSize: 15 }}>
        Speed is only for the Portal Super Admin and Portal Admins.
      </div>
    )
  }
  return <SpeedClient />
}
