import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { needed } from '@/shared/lib/answers'
import { QueueClient } from '@/features/work'
import { SharedTable } from '@/features/shipments/list'
import { shipmentsSharedWithMe } from '@/features/shipments/pages'

export default async function PortalPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  // an external organization has no SHIPMENTS page: the ones it takes part in stand under its steps
  const shared = me.company_type === 'stakeholder' ? needed(await shipmentsSharedWithMe(await createClient())) : null
  return (
    <>
      <QueueClient
        me={{
          id: me.id,
          portal_role: me.portal_role,
          organization_name: me.organization_name,
          isPlatformAdmin: me.isPlatformAdmin,
        }}
      />
      {!!shared?.length && (
        <div style={{ padding: '0 32px 32px' }}>
          <SharedTable shipments={shared} external />
        </div>
      )}
    </>
  )
}
