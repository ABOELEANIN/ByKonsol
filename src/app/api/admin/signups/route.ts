import { NextRequest, NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { id, NO_ID, oneOf, readBody, text } from '@/infra/http/input'
import { buildMail, hasProfile, linkOrigin, mailReady, sendMail, type MailKind } from '@/features/signup/server'
import { signupDecide } from '@/features/signup/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const DECISION = { id, action: oneOf('NEW', 'MATCH', 'INFO', 'REJECT', 'LM', 'LD', 'USER'), reason: text }
const MAILS: Record<string, MailKind | undefined> = {
  NEW: 'open',
  MATCH: 'open',
  INFO: 'info',
  REJECT: 'rejected',
  LM: 'lm',
  LD: 'ld',
}

type Decided = {
  user_id?: string | null
  email?: string | null
  language?: string | null
  full_name?: string
  company?: string
  reason?: string
  status?: string | null
  skipped?: string[]
}
type Admin = ReturnType<typeof createAdminClient>
// Rejected after exploring: the database switched the account off, this ends the sign-in too. Answers what went wrong.
async function closeSignIn(admin: Admin, user?: string | null) {
  if (!user || !(await hasProfile(admin, user))) return ''
  const { error } = await admin.auth.admin.updateUserById(user, { ban_duration: '876000h' })
  return error ? 'Rejected, but the sign-in could not be closed. Switch the user off in Users & Logins' : ''
}
// Mails the result; null when this decision has no mail
async function tell(admin: Admin, kind: MailKind | undefined, r: Decided, origin: string) {
  if (!kind) return null
  if (!mailReady()) return false
  const link = `${origin}${kind === 'info' ? '/onboarding' : '/login'}`
  const { full_name: name, company, reason } = r
  return sendMail(admin, String(r.email), buildMail(kind, r.language, { name, company, reason, link }), {
    from: 'update',
  })
}

/**
 * Portal Super Admin's decision on a registration. The database function public.fn_signup_decide checks the
 * role itself; this route adds what only the server can do: end a rejected person's sign-in and mail the result.
 */
export async function POST(req: NextRequest) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isSuperAdmin) return refuse('Only the Portal Super Admin can decide on new registrations', 403)
  const b = await readBody(req, DECISION, { max: 10_000 })
  const { action } = b
  if (['', NO_ID].includes(b.id) || !action) return refuse('Unknown request', 400)

  const supabase = await createClient()
  const { data, error } = await signupDecide(supabase, {
    p_id: b.id,
    p_action: action,
    p_reason: b.reason || null,
  })
  if (error) return refuse(error.message, 400)
  const r = (data || {}) as Decided
  const admin = createAdminClient()
  const warning = action === 'REJECT' ? await closeSignIn(admin, r.user_id) : ''
  const mailed = await tell(admin, MAILS[action], r, linkOrigin(req.nextUrl.origin))
  return NextResponse.json({ ok: true, status: r.status, mailed, warning, skipped: r.skipped || [] })
}
