'use client'
// What can be done with a user on USERS & LOGINS: make a Logistics Manager or Director, and reset the password.
import { useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { directorMake, setLogisticsManager } from '../data/people'
import type { ULUser } from '../lib/logins'
import type { Role } from '../lib/people'

type Seat = 'lm' | 'ld'

export function useLoginActions(
  viewer: { id: string; role: Role | null },
  focusUser: string,
  flash: (message: string, ok?: boolean) => void,
) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  /** the person whose new role still has to be confirmed */
  const [asked, setAsked] = useState<{ id: string; to: Seat } | null>(null)
  const [resetting, setResetting] = useState<ULUser | null>(null)

  async function giveSeat(u: ULUser, to: Seat) {
    setBusy(true)
    const db = createClient()
    const { error } =
      to === 'lm'
        ? await setLogisticsManager(db, { p_company: u.tenant_id, p_user: u.id })
        : await directorMake(db, { p_user: u.id, p_on: true })
    setBusy(false)
    setAsked(null)
    if (error) return flash(errMsg(error), false)
    flash(to === 'lm' ? 'Logistics Manager set' : 'Logistics Director set')
    router.refresh() // the page sends the new roles; the filters and the open organizations stay
  }
  return { viewer, focusUser, busy, asked, setAsked, giveSeat, resetting, setResetting }
}
export type LoginActionsState = ReturnType<typeof useLoginActions>
