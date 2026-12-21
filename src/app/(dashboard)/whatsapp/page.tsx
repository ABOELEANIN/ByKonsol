import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { WhatsAppClient } from '@/features/messaging/whatsapp'

export default async function WhatsAppPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <WhatsAppClient
      myId={me.id}
      isPlatformAdmin={me.isPlatformAdmin}
      isManager={me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'}
    />
  )
}
