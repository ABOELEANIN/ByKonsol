import { redirect } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { startPageOr } from '@/infra/session/auth'

export const dynamic = 'force-dynamic'

/** Every way of signing in ends here: opens the START PAGE AFTER SIGN-IN that the Portal Super Admin chose. */
export default async function StartPage() {
  redirect(await startPageOr(await createClient(), '/home'))
}
