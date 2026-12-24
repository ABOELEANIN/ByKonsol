import { cache } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { createClient } from '@/infra/supabase/server'

/** The signed-in user, confirmed by the sign-in service, and the database client that belongs to it.
 *  Asked once per server request (React cache): the layout, getMe and the page share one answer. No answer from the sign-in
 *  service is not "signed out": it is asked once more, and then the page says that it could not be made (src/app/error.tsx). */
export const getSignedIn = cache(async () => {
  const supabase = await createClient()
  let answer = await supabase.auth.getUser()
  if (isAuthRetryableFetchError(answer.error)) answer = await supabase.auth.getUser()
  if (isAuthRetryableFetchError(answer.error)) throw answer.error
  return { supabase, user: answer.data.user }
})
