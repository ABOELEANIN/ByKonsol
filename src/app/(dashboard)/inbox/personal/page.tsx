import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { InboxClient } from '@/features/messaging'

export default async function InboxPersonalPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return <InboxClient companyId={me.tenant_id} kind="personal" />
}
