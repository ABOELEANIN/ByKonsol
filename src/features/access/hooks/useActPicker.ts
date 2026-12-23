import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsClients, actAsPartiesForV2, actAsPartiesV2 } from '../data/access'
import { ACT_OPEN, type ActAsState } from '../components/actAsShared'
import { useAnswer } from './useAnswer'

/** What is chosen in the ACT AS window: the client, the kind of organization and the search, with the lists they give */
export function useActPicker(st: ActAsState | null) {
  const [supabase] = useState(() => createClient())
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState('')
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState('')
  const plat = !!st?.platform
  const type = picked || st?.types?.[0] || (st?.internal_ok ? 'INT' : '')

  const askClients = useCallback(() => actAsClients(supabase), [supabase])
  const clients = useAnswer(open && plat ? askClients : null)
  const client = chosen || st?.manager_client_id || st?.client_id || clients.rows?.[0]?.client_id || ''

  const askParties = useCallback(
    () =>
      plat
        ? actAsPartiesForV2(supabase, { p_client: client, p_type: type, p_q: q || null })
        : actAsPartiesV2(supabase, { p_type: type, p_q: q || null }),
    [supabase, plat, client, type, q],
  )
  const parties = useAnswer(open && type && type !== 'INT' && (!plat || client) ? askParties : null, 250)

  useEffect(() => {
    const h = () => setOpen(true)
    window.addEventListener(ACT_OPEN, h)
    return () => window.removeEventListener(ACT_OPEN, h)
  }, [])

  return {
    ...{ open, type, q, setQ, plat, client, clients, parties },
    show: () => setOpen(true),
    close: () => setOpen(false),
    pickType: (t: string) => {
      setPicked(t)
      setQ('')
    },
    pickClient: (id: string) => {
      setChosen(id)
      setQ('')
    },
  }
}
export type ActPicker = ReturnType<typeof useActPicker>
