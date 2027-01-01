// /lm-ld: LD/LM Management (Super Admin, Portal Admin, Logistics Director)
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { LmLdClient } from '@/features/director/lmLd'

export const dynamic = 'force-dynamic'

export default async function LmLdPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const view = me.isSuperAdmin ? 'super' : me.isPlatformAdmin ? 'admin' : me.isDirector ? 'director' : null
  if (!view) redirect('/home')
  return <LmLdClient view={view} />
}
