import { NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { SITE } from '@/features/messaging/whatsappServer'
import { whatsappStatus } from '@/features/messaging/api'

/** Whether WhatsApp is switched on, and the number people message. Setup details only for platform admins. */
export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const { data, error } = await whatsappStatus(supabase)
  if (error) return NextResponse.json({ error: 'WhatsApp status cannot be read' }, { status: 500 })
  const { ready, number, ...setup } = data as Record<string, unknown>
  if (!('phone_id' in setup)) return NextResponse.json({ ready, number })
  return NextResponse.json({ ready, number, setup: { ...setup, webhook: `${SITE}/api/whatsapp/webhook` } })
}
