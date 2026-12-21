import { getMe } from '@/infra/session/me'
import { DataQualityClient } from '@/features/admin/dataQuality'

export const dynamic = 'force-dynamic'

// Portal Super Admin and Portal Admins only; the database function returns nothing to anyone else.
export default async function DataQualityPage() {
  const me = await getMe()
  if (!me?.isPlatformAdmin) {
    return (
      <div style={{ padding: '48px 32px', fontFamily: "'Poppins',sans-serif", color: 'var(--byk-sub)', fontSize: 15 }}>
        Data quality is only for the Portal Super Admin and Portal Admins.
      </div>
    )
  }
  return <DataQualityClient />
}
