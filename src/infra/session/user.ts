import { cache } from 'react'
import { createClient } from '@/infra/supabase/server'

/** The signed-in user, confirmed by the sign-in service, and the database client that belongs to it.
 *  Asked once per server request (React cache): the layout, getMe and the page share one answer. */
export const getSignedIn = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return { supabase, user }
})
