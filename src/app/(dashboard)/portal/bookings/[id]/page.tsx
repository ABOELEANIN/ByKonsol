import { notFound } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { myBooking } from '@/features/shipments/pages'
import { BookingLater, type MyBooking } from '@/features/shipments/tenders'
import { found, recordOf } from '@/shared/lib/answers'
import { Crumbs, PageName } from '@/shared/ui/PageParts'

export default async function BookingRequestPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const booking = recordOf<MyBooking>(found(await myBooking(await createClient(), id)))
  if (!booking) notFound()
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <Crumbs above={[['/portal', 'MY PORTAL']]} here={booking.ref} color="#129AF1" />
      <PageName sub={booking.from}>{booking.ref}</PageName>
      <div style={{ marginTop: 20 }}>
        <BookingLater booking={booking} />
      </div>
    </div>
  )
}
