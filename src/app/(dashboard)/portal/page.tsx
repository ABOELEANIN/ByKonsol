import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { QueueClient } from '@/features/work'

export default async function PortalPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <QueueClient
      me={{
        id: me.id,
        portal_role: me.portal_role,
        organization_name: me.organization_name,
        isPlatformAdmin: me.isPlatformAdmin,
      }}
    />
  )
}
