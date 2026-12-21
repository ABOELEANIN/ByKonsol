import { getMe } from '@/infra/session/me'
import { IntegrationsClient } from '@/features/admin/integrations'

export const dynamic = 'force-dynamic'

export default async function IntegrationsPage() {
  const me = await getMe()
  if (!me?.isPlatformAdmin) {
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
        API integrations are managed by the Portal Super Admin and Portal Admins.
      </div>
    )
  }
  return <IntegrationsClient />
}
