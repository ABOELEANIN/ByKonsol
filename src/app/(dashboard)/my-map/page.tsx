import { redirect } from '@/infra/http/open'
import { getMe, mayUseMyMap } from '@/infra/session/me'
import { MyMapClient } from '@/features/my-map'

export const dynamic = 'force-dynamic'

export default async function MyMapPage() {
  const me = await getMe()
  if (!me) return null
  if (!mayUseMyMap(me)) redirect('/home')
  return <MyMapClient isAdmin={!!me.isPlatformAdmin} companyName={me.organization_name} />
}
