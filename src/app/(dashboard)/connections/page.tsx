import { redirect } from '@/infra/http/open'
import { ConnectionsClient } from '@/features/connections'
import { getMe } from '@/infra/session/me'

export default async function ConnectionsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (me.portal_role !== 'logistics_manager') redirect('/home')
  return <ConnectionsClient />
}
