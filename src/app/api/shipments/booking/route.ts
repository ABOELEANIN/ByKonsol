import { NextRequest, NextResponse } from 'next/server'
import { id, readBody } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { addressForMail } from '@/features/navigation/server'
import { createClient } from '@/infra/supabase/server'
import { bookingMailed, bookingMails } from '@/features/shipments/api'
import { shipmentJourney } from '@/features/shipments/pages'
import type { Journey } from '@/features/shipments/detail'
import { buildMail, linkOrigin, mailReady, rateKey, rateOk, sendMail } from '@/features/signup/server'
import { recordOf, rowsOf } from '@/shared/lib/answers'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

type Reader = Record<'mail_to' | 'name' | 'reference' | 'from_name' | 'sender', string> & { language: string | null }

/** The e-mail to the service provider that a booking is requested: a link to the request in its portal. Only the person who sent it starts it, once. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse('Sign in first', 401)
  const { shipment } = await readBody(req, { shipment: id }, { max: 1_000 })
  // the database answers as this person: the shipment of somebody else is not there
  const journey = recordOf<Journey>((await shipmentJourney(supabase, shipment)).data)
  if (!journey?.may || !journey.booking || journey.booking.answered)
    return refuse('This booking request is not open any more', 404)
  if (!mailReady()) return refuse('MyLogistics cannot send emails yet. Please try again later', 503)
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('booking-mail', shipment), 5, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const { data, error } = await bookingMails(admin, shipment)
  if (error) return refuse('Something went wrong. Please try again.', 503)
  const own = rowsOf<Reader>(data).filter(m => m.sender === auth.user.id)
  const link = linkOrigin(req.nextUrl.origin) + (await addressForMail(supabase, `/portal/bookings/${shipment}`))
  const reached = await Promise.all(
    own.map(m => {
      const facts = { name: m.name, company: m.from_name, number: m.reference, link }
      return sendMail(admin, m.mail_to, buildMail('booking', m.language, facts), { from: 'update' })
    }),
  )
  const sent = reached.filter(Boolean).length
  if (sent) await bookingMailed(admin, shipment)
  return NextResponse.json({ ok: true, sent })
}
