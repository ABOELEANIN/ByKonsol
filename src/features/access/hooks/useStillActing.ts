import { useEffect, useState } from 'react'
import { usePathname, useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { ACT_EVENT, type ActAsState } from '../components/actAsShared'
import { actAsCurrent } from '../data/access'

/** For whom one acts now; empty: for nobody */
const whom = (st: ActAsState | null) =>
  [
    st?.active && `${st.organization_id} ${st.party_type}`,
    st?.internal_user_id,
    st?.manager_customer_id,
    st?.admin_active && 'admin',
  ]
    .filter(Boolean)
    .join('/')

/** Acting ends in the database after 2 hours, without a word to an open page: it would go on naming the other organization over
 *  the empty lists of one's own. So it is asked again every minute, on every page, and when the tab is looked at again. */
export function useStillActing(st: ActAsState | null): [ended: boolean, close: () => void] {
  const [supabase] = useState(() => createClient())
  const [ended, setEnded] = useState(false)
  const router = useRouter()
  const path = usePathname()
  const mine = whom(st)

  useEffect(() => {
    if (!mine) return
    setEnded(false)
    let left = false
    const ask = async () => {
      const { data, error } = await actAsCurrent(supabase)
      if (left || error || !data) return
      const now = whom(data as ActAsState)
      if (now === mine) return
      left = true
      if (!now) setEnded(true)
      window.dispatchEvent(new Event(ACT_EVENT))
      router.refresh()
    }
    const seen = () => {
      if (document.visibilityState === 'visible') void ask()
    }
    // STOP, or another choice, on this page: what was asked before it does not count
    const changed = () => {
      left = true
    }
    void ask()
    const every = setInterval(() => void ask(), 60_000)
    document.addEventListener('visibilitychange', seen)
    window.addEventListener(ACT_EVENT, changed)
    return () => {
      left = true
      clearInterval(every)
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener(ACT_EVENT, changed)
    }
  }, [mine, path, router, supabase])

  return [ended, () => setEnded(false)]
}
