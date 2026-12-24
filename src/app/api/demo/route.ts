import { NextRequest, NextResponse } from 'next/server'
import { clientIp, demoList, demoOpen, rateKey, rateOk } from '@/features/signup/server'
import { id, readBody } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const AGAIN = 'The demo could not be opened. Please try again.'

/** The demo organizations of the sign-in page. */
export async function GET() {
  const { data, error } = await demoList(createAdminClient())
  return error ? refuse(AGAIN, 503) : NextResponse.json({ ok: true, demos: data })
}

/** Signs the visitor in as the Logistics Manager of the chosen demo organization (src/infra/session/demo.ts). */
export async function POST(req: NextRequest) {
  const { organization } = await readBody(req, { organization: id }, { max: 1_000 })
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('demo-ip', clientIp(req)), 30, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const { data: email, error } = await demoOpen(admin, organization)
  if (error) return refuse(AGAIN, 503)
  if (!email) return refuse('This demo is not open any more.', 404)
  const supabase = await createClient()
  // a second visitor in the same moment makes the first link useless: then once more
  for (let tries = 0; tries < 2; tries++) {
    const { data } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    const token_hash = data?.properties?.hashed_token
    if (token_hash && !(await supabase.auth.verifyOtp({ type: 'magiclink', token_hash })).error)
      return NextResponse.json({ ok: true })
  }
  return refuse(AGAIN, 503)
}
