import { useEffect, useState } from 'react'
import { usePathname, useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import {
  actAsAdminStart,
  actAsAdminStop,
  actAsExternalStart,
  actAsManagerStart,
  actAsManagerStop,
  actAsStart,
  actAsStartFor,
  actAsStop,
} from '../data/access'
import { ACT_EVENT, SCOPED, type ActAsState } from '../components/actAsShared'
import type { ActPicker } from './useActPicker'

const goHome = () => {
  window.location.href = '/home'
}

/** Starts and stops acting for somebody else. A refusal is told and changes nothing. */
export function useActing(st: ActAsState | null, picker: ActPicker) {
  const [supabase] = useState(() => createClient())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const router = useRouter()
  const path = usePathname() || ''
  const scoped = SCOPED.includes(path)
  const { customer, type, plat, close } = picker

  /** Pages with an organization picker open on the Portal Customer one acts for */
  const managed = st?.manager_customer_id
  useEffect(() => {
    if (!managed || !SCOPED.includes(path)) return
    const u = new URLSearchParams(window.location.search)
    if (u.get('company')) return
    u.set('company', managed)
    router.replace(path + '?' + u.toString())
  }, [managed, path, router])

  async function run(ask: () => PromiseLike<{ error: unknown }>, then: () => void) {
    setBusy(true)
    setMsg('')
    const { error } = await ask()
    setBusy(false)
    if (error) return setMsg(errMsg(error))
    then()
  }
  const changed = () => {
    close()
    window.dispatchEvent(new Event(ACT_EVENT))
  }
  const showPage = (address: string) => {
    changed()
    if (scoped) router.push(address)
    else router.refresh()
  }

  return {
    ...{ busy, msg },
    forget: () => setMsg(''),
    /** The whole app then shows the pages of a Portal Admin; the page one is on may be only for the Super Admin */
    startAdmin: () => run(() => actAsAdminStart(supabase), goHome),
    stopAdmin: () => run(() => actAsAdminStop(supabase), goHome),
    startManager: () =>
      run(
        () => actAsManagerStart(supabase, { p_customer: customer }),
        () => showPage(path + '?company=' + customer),
      ),
    stopManager: () =>
      run(
        () => actAsManagerStop(supabase),
        () => showPage(path),
      ),
    start: (id: string) =>
      run(
        () =>
          plat
            ? actAsStartFor(supabase, { p_customer: customer, p_company: id, p_type: type })
            : actAsStart(supabase, { p_company: id, p_type: type }),
        changed,
      ),
    stop: () => run(() => actAsStop(supabase), st?.as_admin ? goHome : changed),
    /** The whole app then shows the view of that organization's External Admin */
    startExternal: (id: string) =>
      run(
        () =>
          actAsExternalStart(supabase, {
            p_customer: plat ? customer : st?.manager_customer_id || null,
            p_company: id,
            p_type: type,
          }),
        goHome,
      ),
  }
}
export type Acting = ReturnType<typeof useActing>
