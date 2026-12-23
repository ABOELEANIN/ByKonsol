import type { AnyDb } from '@/infra/supabase/types'
import { MAP_FULL, startPageOr } from './auth'

/** Opens the chosen start page after a sign-in button. The browser allows full screen only shortly after a click, so
 *  ask for it here; the move inside the app keeps it. With two-step sign-in the page of the code asks. */
export async function openStart(
  db: AnyDb,
  router: { push: (href: string) => void; refresh: () => void },
  codeFirst = false,
) {
  const start = await startPageOr(db, '/home')
  if (start === MAP_FULL && !codeFirst) await document.documentElement.requestFullscreen?.().catch(() => {})
  router.push(start)
  router.refresh()
}
