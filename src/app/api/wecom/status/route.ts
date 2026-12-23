import { NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { refuse } from '@/infra/http/refuse'
import { SITE } from '@/features/messaging/whatsappServer'
import { wecomStatus } from '@/features/messaging/api'

/** Whether WeCom is connected. What has to be pasted at WeCom only for platform admins. */
export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Sign in first', 401)
  const { data, error } = await wecomStatus(supabase)
  if (error) return refuse('WeCom status cannot be read', 500)
  const { ready, setup } = data as { ready: boolean; setup?: object }
  if (!setup) return NextResponse.json({ ready })
  return NextResponse.json({ ready, setup: { ...setup, callback: `${SITE}/api/wecom/callback` } })
}
