import { NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { dropDraft, hasProfile } from '@/features/signup/server'

export const dynamic = 'force-dynamic'

/**
 * "I already have a ByKonsol account": removes the empty sign-in that Google, LinkedIn or the e-mail link just
 * made, so the person can link that Google or LinkedIn account to their existing login. Only the caller's own
 * sign-in, only without a company, and only before a registration was sent.
 */
export async function POST() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ ok: false, error: 'Sign in first' }, { status: 401 })
  const admin = createAdminClient()
  if ((await hasProfile(admin, auth.user.id)) || !(await dropDraft(admin, auth.user.id)))
    return NextResponse.json({ ok: false, error: 'Your registration was already sent' }, { status: 409 })
  await supabase.auth.signOut()
  const { error } = await admin.auth.admin.deleteUser(auth.user.id)
  if (error) return NextResponse.json({ ok: false, error: 'Something went wrong. Please try again' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
