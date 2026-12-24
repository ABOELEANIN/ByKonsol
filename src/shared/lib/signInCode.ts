// Why a step of two-step sign-in was refused, in words that every language has.
import { isAuthRetryableFetchError } from '@supabase/supabase-js'

/** For anything but the code itself: the sign-in service answers in English and in its own words. */
export const TRY_AGAIN = 'Something went wrong. Please try again'

/** The code is only called wrong when the sign-in service saw it. `again`: the typed code may be sent once more. */
export const codeRefusal = (error: { status?: number }) =>
  isAuthRetryableFetchError(error) || error.status === 429
    ? { why: TRY_AGAIN, again: true }
    : { why: 'That code did not work. Try again with the newest code.', again: false }
