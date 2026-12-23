import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { WhatsAppSetupClient } from '@/features/messaging/whatsapp'

export default async function WhatsAppSetupPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return <WhatsAppSetupClient myId={me.id} />
}
