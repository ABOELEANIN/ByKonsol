import { getMe } from '@/infra/session/me'
import { MyMapClient } from '@/features/my-map'

export const dynamic = 'force-dynamic'

export default async function MyMapPage() {
  const me = await getMe()
  if (!me) return null
  return <MyMapClient isAdmin={!!me.isPlatformAdmin} companyName={me.organization_name} />
}
