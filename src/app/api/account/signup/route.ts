import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { readBody, text } from '@/infra/http/input'
import { isLocale } from '@/infra/i18n/messages'
import {
  buildMail,
  clientIp,
  hasProfile,
  isEmail,
  isPortalAddress,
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

/**
 * Register with an e-mail address. The answer is always the same, whether or not the address is known.
 * The password is chosen only after the mailed link is opened, so nobody can prepare an account on
 * somebody else's address.
 */
export async function POST(req: NextRequest) {
  const b = await readBody(req, { email: text, language: text, company_fax: text }, { max: 4_000 })
  const email = b.email.toLowerCase()
  const language = isLocale(b.language) ? b.language : 'en'
  if (!isEmail(email) || isPortalAddress(email))
    return NextResponse.json(
      { ok: false, error: 'Enter your work email, for example you@company.com' },
      { status: 400 },
    )
  if (!mailReady()) return NextResponse.json({ ok: false, code: 'mail_off' }, { status: 503 })
  // Hidden field that people never see: only a robot fills it
  if (b.company_fax) return NextResponse.json({ ok: true })

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('signup-ip', clientIp(req)), 10, 60)))
    return NextResponse.json({ ok: false, error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })

  const origin = linkOrigin(req.nextUrl.origin)
  // After the answer is sent, so its timing does not show whether the address is known
  after(async () => {
    try {
      if (!(await rateOk(admin, rateKey('mail', email), 3, 60))) return
      let target = await recoveryTarget(admin, email)
      if (!target) {
        const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: false })
        // An address that exists but may not sign in (switched off, company SSO) gets no e-mail
        if (error || !data.user) return
        target = { user_id: data.user.id, login: email, name: '', language, mail_to: email }
      }
      const known = await hasProfile(admin, target.user_id)
      const { data: link, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.login })
      const token = link?.properties?.hashed_token
      if (error || !token) throw new Error('no link')
      await sendMail(
        admin,
        target.mail_to,
        buildMail(known ? 'reset' : 'signup', known ? target.language || language : language, {
          name: known ? target.name : '',
          link: `${origin}/reset?token_hash=${encodeURIComponent(token)}`,
        }),
      )
    } catch (e) {
      console.error('signup mail:', (e as Error)?.message)
    }
  })
  return NextResponse.json({ ok: true })
}
