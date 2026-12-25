import { NextResponse } from 'next/server'
import { endActing } from '@/infra/session/auth'
import { signOutScope } from '@/infra/session/demo'
import { createClient } from '@/infra/supabase/server'

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  await endActing(supabase, data.user)
  await supabase.auth.signOut({ scope: signOutScope(data.user) })
  return NextResponse.redirect(new URL('/login', req.url), { status: 303 })
}
