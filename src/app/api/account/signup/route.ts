import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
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

type Admin = ReturnType<typeof createAdminClient>

// whom the mail goes to: a person already known, or a new account. Null for an address that exists
// but may not sign in (switched off, company SSO)
async function targetOf(admin: Admin, email: string, language: string) {
  const known = await recoveryTarget(admin, email)
  if (known) return known
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: false })
  if (error || !data.user) return null
  return { user_id: data.user.id, login: email, name: '', language, mail_to: email }
}

async function mailLink(admin: Admin, email: string, language: string, origin: string) {
  if (!(await rateOk(admin, rateKey('mail', email), 3, 60))) return
  const target = await targetOf(admin, email, language)
  if (!target) return
  const known = await hasProfile(admin, target.user_id)
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.login })
  const token = data?.properties?.hashed_token
  if (error || !token) throw new Error('no link')
  const link = `${origin}/reset?token_hash=${encodeURIComponent(token)}`
  const mail = known
    ? buildMail('reset', target.language || language, { name: target.name, link })
    : buildMail('signup', language, { name: '', link })
  await sendMail(admin, target.mail_to, mail)
}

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
    return refuse('Enter your work email, for example you@company.com', 400)
  if (!mailReady())
    return refuse('MyLogistics cannot send emails yet. Please try again later', 503, { code: 'mail_off' })
  // Hidden field that people never see: only a robot fills it
  if (b.company_fax) return NextResponse.json({ ok: true })

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('signup-ip', clientIp(req)), 10, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)

  const origin = linkOrigin(req.nextUrl.origin)
  // After the answer is sent, so its timing does not show whether the address is known
  after(() => mailLink(admin, email, language, origin).catch(e => console.error('signup mail:', (e as Error)?.message)))
  return NextResponse.json({ ok: true })
}
