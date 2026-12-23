import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { readBody, text } from '@/infra/http/input'
import { isLocale } from '@/infra/i18n/messages'
import {
  buildMail,
  clientIp,
  linkOrigin,
  mailReady,
  rateKey,
  rateOk,
  recoveryTarget,
  sendMail,
} from '@/features/signup/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** Forgot password: always the same answer. The link goes to the login e-mail, or to the verified recovery e-mail. */
export async function POST(req: NextRequest) {
  const b = await readBody(req, { login: text, language: text }, { max: 4_000 })
  const { login } = b
  if (login.length < 3 || login.length > 200)
    return NextResponse.json({ ok: false, error: 'Enter your username or email' }, { status: 400 })
  if (!mailReady()) return NextResponse.json({ ok: false, code: 'mail_off' }, { status: 503 })

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('forgot-ip', clientIp(req)), 10, 60)))
    return NextResponse.json({ ok: false, error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })

  const origin = linkOrigin(req.nextUrl.origin)
  after(async () => {
    try {
      const target = await recoveryTarget(admin, login)
      if (!target || !(await rateOk(admin, rateKey('mail', target.mail_to), 3, 60))) return
      const { data: link, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.login })
      const token = link?.properties?.hashed_token
      if (error || !token) throw new Error('no link')
      await sendMail(
        admin,
        target.mail_to,
        buildMail('reset', target.language || (isLocale(b.language) ? b.language : 'en'), {
          name: target.name,
          link: `${origin}/reset?token_hash=${encodeURIComponent(token)}`,
        }),
      )
    } catch (e) {
      console.error('forgot mail:', (e as Error)?.message)
    }
  })
  return NextResponse.json({ ok: true })
}
