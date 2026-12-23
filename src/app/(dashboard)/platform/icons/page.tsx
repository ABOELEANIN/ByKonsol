import { getMe } from '@/infra/session/me'
import { IconLibrary } from '@/features/platform/icons'

export const dynamic = 'force-dynamic'

export default async function IconLibraryPage() {
  const me = await getMe()
  if (!me?.isSuperAdmin) {
    return (
      <div style={{ padding: '48px 32px', color: 'var(--byk-sub)', fontSize: 15 }}>
        The icon library is only for the Portal Super Admin.
      </div>
    )
  }
  return <IconLibrary />
}
