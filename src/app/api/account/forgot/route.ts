import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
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
async function tokenFor(admin: ReturnType<typeof createAdminClient>, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })
  const token = data?.properties?.hashed_token
  if (error || !token) throw new Error('no link')
  return token
}

export async function POST(req: NextRequest) {
  const b = await readBody(req, { login: text, language: text }, { max: 4_000 })
  const { login } = b
  if (login.length < 3 || login.length > 200) return refuse('Enter your username or email', 400)
  if (!mailReady())
    return refuse('MyLogistics cannot send emails yet. Please try again later', 503, { code: 'mail_off' })

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('forgot-ip', clientIp(req)), 10, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)

  const origin = linkOrigin(req.nextUrl.origin)
  after(async () => {
    try {
      const target = await recoveryTarget(admin, login)
      if (!target || !(await rateOk(admin, rateKey('mail', target.mail_to), 3, 60))) return
      const token = await tokenFor(admin, target.login)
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
