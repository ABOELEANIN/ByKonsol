import { getMe } from '@/lib/me'
import MyMapClient from './MyMapClient'

export const dynamic = 'force-dynamic'

export default async function MyMapPage() {
  const me = await getMe()
  if (!me) return null
  return <MyMapClient isAdmin={!!me.isPlatformAdmin} companyName={me.company_name} />
}
