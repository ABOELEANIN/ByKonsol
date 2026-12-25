import { randomInt } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { ifSent, rawText, readBody, text } from '@/infra/http/input'
import {
  buildMail,
  codeHash,
  isEmail,
  isPortalAddress,
  mailReady,
  rateKey,
  rateOk,
  recoveryStart,
  recoveryVerify,
  sendMail,
} from '@/features/signup/server'
import { isLocale } from '@/infra/i18n/messages'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const no = (error: string, status = 400) => refuse(error, status)

const WRONG = 'Something went wrong. Please try again'
type Asked = { admin: ReturnType<typeof createAdminClient>; user: string }

// The code from the e-mail confirms the address
async function confirm({ admin, user }: Asked, typed: string) {
  const code = typed.replace(/\s/g, '')
  if (!/^\d{6}$/.test(code)) return no('That code is not correct')
  const { data, error } = await recoveryVerify(admin, user, codeHash(user, code))
  if (error) return no(WRONG, 500)
  const r = data as { ok?: boolean; reason?: string } | null
  return r?.ok ? NextResponse.json({ ok: true }) : no(r?.reason || 'That code is not correct')
}

// Keeps the new address after the password was checked, and mails the code to it
async function start({ admin, user }: Asked, b: { email: string; password: string; language: string }) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const { data, error } = await recoveryStart(admin, user, b.password, b.email, codeHash(user, code))
  if (error) return no(WRONG, 500)
  const r = data as { ok?: boolean; reason?: string } | null
  if (!r?.ok) return no(r?.reason || WRONG)
  const sent = await sendMail(admin, b.email, buildMail('code', isLocale(b.language) ? b.language : 'en', { code }))
  return sent ? NextResponse.json({ ok: true }) : no('The e-mail could not be sent. Please try again later', 502)
}

/** Recovery e-mail of the signed-in person: {email, password} mails a 6-digit code, {code} confirms it. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return no('Sign in first', 401)
  const user = auth.user.id
  const b = await readBody(req, { code: ifSent(text), email: text, password: rawText, language: text }, { max: 4_000 })
  const asked = { admin: createAdminClient(), user }
  if (b.code !== undefined) return confirm(asked, b.code)

  const email = b.email.toLowerCase()
  if (!isEmail(email) || isPortalAddress(email)) return no('Enter a real e-mail address you can open')
  if (!mailReady())
    return refuse('MyLogistics cannot send emails yet. Please try again later', 503, { code: 'mail_off' })
  if (!(await rateOk(asked.admin, rateKey('recovery', user), 5, 60)))
    return no('Too many tries. Please wait an hour and try again', 429)
  return start(asked, { ...b, email })
}
