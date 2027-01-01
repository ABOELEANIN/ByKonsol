import { NextRequest, NextResponse } from 'next/server'
import { id, readBody } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { addressForMail } from '@/features/navigation/server'
import { createClient } from '@/infra/supabase/server'
import { comparisonMailed, comparisonMails } from '@/features/shipments/api'
import { tenderComparison } from '@/features/shipments/pages'
import type { Comparison } from '@/features/shipments/comparison'
import { buildMail, linkOrigin, mailReady, rateKey, rateOk, sendMail } from '@/features/signup/server'
import { recordOf, rowsOf } from '@/shared/lib/answers'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

type Reader = Record<'comparison' | 'mail_to' | 'name' | 'tender_no' | 'from_name' | 'sender', string> & {
  language: string | null
}

/** The e-mail to the Logistics Manager and Director that a comparison of quotes waits for them. Only the person who sent it starts it, once. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse('Sign in first', 401)
  const { tender } = await readBody(req, { tender: id }, { max: 1_000 })
  // the database answers as this person: somebody else's tender is not there
  const form = recordOf<Comparison>((await tenderComparison(supabase, tender)).data)
  if (form?.history[0]?.status !== 'SENT') return refuse('This does not wait for an approval any more', 404)
  if (!mailReady()) return refuse('MyLogistics cannot send emails yet. Please try again later', 503)
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('comparison-mail', tender), 5, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const { data, error } = await comparisonMails(admin, tender)
  if (error) return refuse('Something went wrong. Please try again.', 503)
  const own = rowsOf<Reader>(data).filter(m => m.sender === auth.user.id)
  const link =
    linkOrigin(req.nextUrl.origin) +
    (await addressForMail(supabase, `/shipments/${form.shipment.id}/comparison/${tender}`))
  const reached = await Promise.all(
    own.map(m => {
      const facts = { name: m.name, company: m.from_name, number: m.tender_no, link }
      return sendMail(admin, m.mail_to, buildMail('comparison', m.language, facts), { from: 'update' })
    }),
  )
  const sent = reached.filter(Boolean).length
  if (sent) await comparisonMailed(admin, own[0].comparison)
  return NextResponse.json({ ok: true, sent })
}
