import { getMe } from '@/infra/session/me'
import { SuperSettingsClient } from '@/features/admin/settings'

export const dynamic = 'force-dynamic'

export default async function SuperSettingsPage() {
  const me = await getMe()
  if (!me?.isSuperAdmin) {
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
        Super Admin Settings are only for the Portal Super Admin.
      </div>
    )
  }
  return <SuperSettingsClient />
}
