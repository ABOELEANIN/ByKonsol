import { redirect } from 'next/navigation'
import { getMe } from '@/lib/me'
import InboxClient from './InboxClient'

export default async function InboxPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return <InboxClient companyId={me.tenant_id} />
}
