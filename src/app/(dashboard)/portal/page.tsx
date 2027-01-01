import { redirect } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { needed, recordOf } from '@/shared/lib/answers'
import { QueueClient } from '@/features/work'
import { SharedTable } from '@/features/shipments/list'
import { issuedChoices, myBookings, myTenders, shipmentsSharedWithMe } from '@/features/shipments/pages'
import { AskToShip, BookingList, RequestList } from '@/features/shipments/tenders'
import type { StartChoices } from '@/features/shipments/new'

export default async function PortalPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  // an external organization has no SHIPMENTS page: the ones it takes part in stand under its steps
  const db = await createClient()
  const shared = me.company_type === 'stakeholder' ? needed(await shipmentsSharedWithMe(db)) : null
  const [tenders, booked, issued] = await Promise.all([myTenders(db), myBookings(db), issuedChoices(db)])
  const [requests, bookings] = [needed(tenders) ?? [], needed(booked) ?? []]
  return (
    <>
      <AskToShip choices={recordOf<StartChoices>(needed(issued))} />
      {bookings.length > 0 && (
        <div style={{ padding: '0 32px' }}>
          <BookingList bookings={bookings} />
        </div>
      )}
      {requests.length > 0 && (
        <div style={{ padding: '0 32px' }}>
          <RequestList requests={requests} />
        </div>
      )}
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
