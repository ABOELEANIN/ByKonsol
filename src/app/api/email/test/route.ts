import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { rateKey, rateOk } from '@/features/signup/server'
import { createClient } from '@/infra/supabase/server'
import { testImap, testSmtp } from '@/features/messaging/mailServer'
import { jsonBody } from '@/infra/http/body'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 45

/** "Test connection" in the mailbox setup drawer. Signed-in users only; nothing is stored here. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false, error: 'Please sign in again' }, { status: 401 })

  const b = await jsonBody(req)
  const user_ = String(b.username || b.email || '').trim()
  const password = String(b.password || '')
  if (!user_ || !password)
    return NextResponse.json({ ok: false, error: 'Enter the username and password' }, { status: 400 })
  if (!b.imap_host || !b.smtp_host)
    return NextResponse.json({ ok: false, error: 'Enter both servers' }, { status: 400 })

  if (!(await rateOk(createAdminClient(), rateKey('mail-test', user.id), 20, 60)))
    return NextResponse.json({ ok: false, error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })

  const [imap, smtp] = await Promise.all([
    testImap({
      host: String(b.imap_host).trim(),
      port: Number(b.imap_port) || 993,
      secure: b.imap_ssl !== false,
      user: user_,
      password,
    }),
    testSmtp({
      host: String(b.smtp_host).trim(),
      port: Number(b.smtp_port) || 465,
      secure: b.smtp_ssl !== false,
      user: user_,
      password,
    }),
  ])
  return NextResponse.json({ ok: imap.ok && smtp.ok, imap, smtp })
}
