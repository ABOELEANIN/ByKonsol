import { getMe } from '@/infra/session/me'
import { GraphicsLibrary } from '@/features/platform/graphics'

export const dynamic = 'force-dynamic'

export default async function GraphicsPage() {
  const me = await getMe()
  if (!me?.isSuperAdmin) {
    return (
      <div style={{ padding: '48px 32px', color: 'var(--byk-sub)', fontSize: 15 }}>
        The graphics of the app are only for the Portal Super Admin.
      </div>
    )
  }
  return <GraphicsLibrary />
}
