import { NextRequest, NextResponse } from 'next/server'
import { id, readBody } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { addressForMail } from '@/features/navigation/server'
import { createClient } from '@/infra/supabase/server'
import { loadMailed, loadMails } from '@/features/shipments/api'
import { loadOf } from '@/features/shipments/pages'
import type { Load } from '@/features/shipments/load'
import { buildMail, linkOrigin, mailReady, rateKey, rateOk, sendMail } from '@/features/signup/server'
import { recordOf, rowsOf } from '@/shared/lib/answers'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

type Reader = Record<'mail_to' | 'name' | 'label' | 'from_name' | 'sender', string> & {
  language: string | null
}

/** The e-mail to the Logistics Manager and Director that a shipment waits until they assign one service provider. Only the person who sent it starts it, once. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse('Sign in first', 401)
  const { load } = await readBody(req, { load: id }, { max: 1_000 })
  // the database answers as this person: what somebody else sent is not there
  const form = recordOf<Load>((await loadOf(supabase, load)).data)
  if (form?.status !== 'SENT') return refuse('This does not wait for an approval any more', 404)
  if (!mailReady()) return refuse('MyLogistics cannot send emails yet. Please try again later', 503)
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('load-mail', load), 5, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const { data, error } = await loadMails(admin, load)
  if (error) return refuse('Something went wrong. Please try again.', 503)
  const own = rowsOf<Reader>(data).filter(m => m.sender === auth.user.id)
  const link = linkOrigin(req.nextUrl.origin) + (await addressForMail(supabase, `/shipments/load/${load}`))
  const reached = await Promise.all(
    own.map(m => {
      const facts = { name: m.name, company: m.from_name, number: m.label, link }
      return sendMail(admin, m.mail_to, buildMail('load', m.language, facts), { from: 'update' })
    }),
  )
  const sent = reached.filter(Boolean).length
  if (sent) await loadMailed(admin, load)
  return NextResponse.json({ ok: true, sent })
}
