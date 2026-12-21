import { getMe } from '@/infra/session/me'
import { SessionsClient } from '@/features/admin/sessions'

export const dynamic = 'force-dynamic'

export default async function SessionsPage() {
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
        Sessions are only for the Portal Super Admin and Portal Admins.
      </div>
    )
  }
  return <SessionsClient isSuperAdmin={!!me.isSuperAdmin} />
}
