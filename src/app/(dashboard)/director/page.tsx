// /director: Logistics Director workspace (his companies). Admins manage Directors on /lm-ld.
import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { DirectorClient } from '@/features/director'

export const dynamic = 'force-dynamic'

export default async function DirectorPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (me.isPlatformAdmin) redirect('/lm-ld')
  if (!me.isDirector) redirect('/home')
  return <DirectorClient isAdmin={false} />
}
