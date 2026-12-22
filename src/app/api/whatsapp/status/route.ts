import { NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { SITE, waEnv, waReady } from '@/features/messaging/whatsappServer'
import { usersTable } from '@/features/messaging/api'

/** Whether WhatsApp is switched on, and the number people message. Setup details only for platform admins. */
export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const { data: me } = await usersTable(supabase).select('portal_role').eq('id', user.id).maybeSingle()
  const e = waEnv()
  const out: { ready: boolean; number: string | null; setup?: Record<string, boolean> } & Record<string, unknown> = {
    ready: waReady(),
    number: e.display || null,
  }
  if (me?.portal_role === 'super_admin' || me?.portal_role === 'portal_admin') {
    out.setup = {
      WHATSAPP_TOKEN: !!e.token,
      WHATSAPP_PHONE_NUMBER_ID: !!e.phoneId,
      WHATSAPP_APP_SECRET: !!e.appSecret,
      WHATSAPP_VERIFY_TOKEN: !!e.verifyToken,
      WHATSAPP_DISPLAY_NUMBER: !!e.display,
    }
    out.webhook = `${SITE}/api/whatsapp/webhook`
  }
  return NextResponse.json(out)
}
