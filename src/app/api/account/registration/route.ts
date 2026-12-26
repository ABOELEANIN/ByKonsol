import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { CONTACT } from '@/infra/http/site'
import { linkOrigin, ownerMail, sendMail } from '@/features/signup/server'
import { signupSubmit } from '@/features/signup/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** Finish the onboarding: public.fn_signup_submit runs as the signed-in person, then ByKONSOL's own mailbox is told. */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse('Sign in first', 401)
  const { data, error } = await signupSubmit(supabase)
  if (error) return refuse(error.message, 400)
  const me = (data || {}) as { full_name?: string; email?: string; organization_name?: string; state?: string }
  const origin = linkOrigin(req.nextUrl.origin)
  after(async () => {
    const admin = createAdminClient()
    const mail = ownerMail({
      name: String(me.full_name || ''),
      email: String(me.email || ''),
      company: String(me.organization_name || ''),
      held: me.state === 'held',
      link: `${origin}/platform/organizations`,
    })
    await sendMail(admin, CONTACT, mail, { toOwner: true, from: 'update' })
  })
  return NextResponse.json({ ok: true, me })
}
