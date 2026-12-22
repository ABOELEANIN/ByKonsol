import { NextRequest, NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { jsonBody } from '@/infra/http/body'
import { buildMail, hasProfile, linkOrigin, mailReady, sendMail, type MailKind } from '@/features/signup/server'
import { signupDecide } from '@/features/signup/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const ACTIONS = ['NEW', 'MATCH', 'INFO', 'REJECT', 'LM', 'LD', 'USER']
const MAILS: Record<string, MailKind | undefined> = {
  NEW: 'open',
  MATCH: 'open',
  INFO: 'info',
  REJECT: 'rejected',
  LM: 'lm',
  LD: 'ld',
}

/**
 * Portal Super Admin's decision on a registration. The database function public.fn_signup_decide checks the
 * role itself; this route adds what only the server can do: end a rejected person's sign-in and mail the result.
 */
export async function POST(req: NextRequest) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isSuperAdmin)
    return NextResponse.json({ error: 'Only the Portal Super Admin can decide on new registrations' }, { status: 403 })
  const b = await jsonBody(req, { max: 10_000 })
  const action = String(b.action || '')
  if (!/^[0-9a-f-]{36}$/i.test(String(b.id || '')) || !ACTIONS.includes(action))
    return NextResponse.json({ error: 'Unknown request' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await signupDecide(supabase, {
    p_id: b.id as string | null,
    p_action: action,
    p_reason: String(b.reason || '') || null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  const r = (data || {}) as {
    user_id?: string | null
    email?: string | null
    language?: string | null
    full_name?: string
    company?: string
    reason?: string
    status?: string | null
    skipped?: string[]
  }
  const admin = createAdminClient()
  let warning = ''
  // Rejected after exploring: the database switched the account off, this ends the sign-in too
  if (action === 'REJECT' && r.user_id && (await hasProfile(admin, r.user_id))) {
    const { error: e } = await admin.auth.admin.updateUserById(r.user_id, { ban_duration: '876000h' })
    if (e) warning = 'Rejected, but the sign-in could not be closed. Switch the user off in Users & Logins'
  }
  const kind = MAILS[action]
  const mailed = kind
    ? mailReady() &&
      (await sendMail(
        admin,
        String(r.email),
        buildMail(kind, r.language, {
          name: r.full_name,
          company: r.company,
          reason: r.reason,
          link: `${linkOrigin(req.nextUrl.origin)}${kind === 'info' ? '/onboarding' : '/login'}`,
        }),
      ))
    : null
  return NextResponse.json({ ok: true, status: r.status, mailed, warning, skipped: r.skipped || [] })
}
