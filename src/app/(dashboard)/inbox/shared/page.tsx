import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { InboxClient } from '@/features/messaging'
import { myMailboxes } from '@/features/messaging/mailboxServer'

export default async function InboxSharedPage() {
  const [me, mailboxes] = await Promise.all([getMe(), myMailboxes()])
  if (!me) redirect('/login')
  return <InboxClient companyId={me.tenant_id} mailboxes={mailboxes} kind="shared" />
}
