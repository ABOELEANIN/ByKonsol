import { redirect } from '@/infra/http/open'
import { getMe, mayUseMyMap } from '@/infra/session/me'
import { MyMapClient } from '@/features/my-map'

export const dynamic = 'force-dynamic'

/** My MAP that opens over the whole window. Its own address, so that it can be chosen as the start page. */
export default async function MyMapFullPage() {
  const me = await getMe()
  if (!me) return null
  if (!mayUseMyMap(me)) redirect('/home')
  return <MyMapClient isAdmin={!!me.isPlatformAdmin} companyName={me.organization_name} startFull />
}
