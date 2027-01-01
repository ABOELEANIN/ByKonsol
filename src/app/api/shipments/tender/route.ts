import { NextRequest, NextResponse } from 'next/server'
import { id, readBody } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { addressForMail } from '@/features/navigation/server'
import { createClient } from '@/infra/supabase/server'
import { tenderMailed, tenderMails } from '@/features/shipments/api'
import { shipmentTender } from '@/features/shipments/pages'
import type { ShipmentTender } from '@/features/shipments/detail'
import { buildMail, linkOrigin, mailReady, rateKey, rateOk, sendMail } from '@/features/signup/server'
import { recordOf, rowsOf } from '@/shared/lib/answers'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

type Reader = Record<'provider' | 'mail_to' | 'name' | 'tender_no' | 'from_name' | 'due_at', string> & {
  language: string | null
}

/** Until when to answer; the reader may be anywhere, so the time is named */
const until = (at: string) => [at.slice(0, 10), at.slice(11, 16), 'UTC'].join(' ')

/** May this person send it: the Logistics team, for an open tender that was sent. The database answers as that person. */
async function mayMail(db: Awaited<ReturnType<typeof createClient>>, shipment: string, tender: string) {
  const plan = recordOf<ShipmentTender>((await shipmentTender(db, shipment)).data)
  return !!plan?.may && plan.tenders.some(t => t.id === tender && t.open && t.sent)
}

/** The e-mail of a spot quote request, to the service providers that have not answered: a link to the request in their portal. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse('Sign in first', 401)
  const { shipment, tender } = await readBody(req, { shipment: id, tender: id }, { max: 1_000 })
  if (!(await mayMail(supabase, shipment, tender))) return refuse('This tender is not open any more', 404)
  if (!mailReady()) return refuse('MyLogistics cannot send emails yet. Please try again later', 503)
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('tender-mail', tender), 3, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const { data, error } = await tenderMails(admin, tender)
  if (error) return refuse('Something went wrong. Please try again.', 503)
  const link = linkOrigin(req.nextUrl.origin) + (await addressForMail(supabase, `/portal/tenders/${tender}`))
  const reached = await Promise.all(
    rowsOf<Reader>(data).map(async m => {
      const facts = { name: m.name, company: m.from_name, number: m.tender_no, until: until(m.due_at), link }
      return (await sendMail(admin, m.mail_to, buildMail('tender', m.language, facts), { from: 'update' }))
        ? m.provider
        : null
    }),
  )
  const providers = [...new Set(reached.filter(p => p !== null))]
  if (providers.length) await tenderMailed(admin, tender, providers)
  return NextResponse.json({ ok: true, sent: providers })
}
