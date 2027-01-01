import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { WecomClient } from '@/features/messaging/wecom'

export default async function WecomPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <WecomClient
      isPlatformAdmin={me.isPlatformAdmin}
      isManager={me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'}
    />
  )
}
