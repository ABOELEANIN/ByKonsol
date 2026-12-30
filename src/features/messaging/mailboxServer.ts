// Server side only: the mailboxes of the signed-in person, so that the inbox comes with them and need not ask for them first.
import { getSignedIn } from '@/infra/session/user'
import { emailMyMailboxes } from './data/messaging'
import type { Box } from './lib/inbox'

/** The page never waits longer than this for them (milliseconds) */
const PATIENCE = 800

/** The mailboxes, or undefined when there is no quick answer: the page then asks for them itself, and says why when it cannot. */
export async function myMailboxes(): Promise<Box[] | undefined> {
  let late: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<undefined>(done => (late = setTimeout(done, PATIENCE, undefined)))
  const asked = getSignedIn()
    .then(({ supabase }) => emailMyMailboxes(supabase))
    .then(({ data }) => (data ? (data as Box[]) : undefined))
    .catch(() => undefined)
  const boxes = await Promise.race([asked, tooLate])
  clearTimeout(late)
  return boxes
}
