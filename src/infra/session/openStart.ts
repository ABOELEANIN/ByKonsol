import type { AnyDb } from '@/infra/supabase/types'
import { through } from '@/infra/http/open'
import { MAP_FULL, startPageOr } from './auth'
import { takeWantedPage } from './wantedPage'

/** Opens the page that the person wanted before the sign-in, else the chosen start page. Before the code of the two-step
 *  sign-in the wanted page goes on waiting. The browser allows full screen only shortly after a click, so
 *  ask for it here; the move inside the app keeps it. With two-step sign-in the page of the code asks. */
export async function openStart(
  db: AnyDb,
  router: { push: (href: string) => void; refresh: () => void },
  codeFirst = false,
) {
  const wanted = codeFirst ? '' : takeWantedPage()
  // it came as an address: loaded whole, so that one from before a page was moved is not found, as without the sign-in
  if (wanted) return location.assign(wanted)
  const start = await startPageOr(db, '/home')
  if (start === MAP_FULL && !codeFirst) await document.documentElement.requestFullscreen?.().catch(() => {})
  router.push(through(start))
  router.refresh()
}
