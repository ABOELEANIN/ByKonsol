import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsCustomers, actAsPartiesForV2, actAsPartiesV2 } from '../data/access'
import { ACT_OPEN, type ActAsState } from '../components/actAsShared'
import { useAnswer } from './useAnswer'

/** What is chosen in the ACT AS window: the Portal Customer, the kind of organization and the search, with the lists they give */
export function useActPicker(st: ActAsState | null) {
  const [supabase] = useState(() => createClient())
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState('')
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState('')
  const plat = !!st?.platform
  const type = picked || st?.types?.[0] || (st?.internal_ok ? 'INT' : '')

  const askCustomers = useCallback(() => actAsCustomers(supabase), [supabase])
  const customers = useAnswer(open && plat ? askCustomers : null)
  const customer = chosen || st?.manager_customer_id || st?.customer_id || customers.rows?.[0]?.customer_id || ''

  const askParties = useCallback(
    () =>
      plat
        ? actAsPartiesForV2(supabase, { p_customer: customer, p_type: type, p_q: q || null })
        : actAsPartiesV2(supabase, { p_type: type, p_q: q || null }),
    [supabase, plat, customer, type, q],
  )
  const parties = useAnswer(open && type && type !== 'INT' && (!plat || customer) ? askParties : null, 250)

  useEffect(() => {
    const h = () => setOpen(true)
    window.addEventListener(ACT_OPEN, h)
    return () => window.removeEventListener(ACT_OPEN, h)
  }, [])

  return {
    ...{ open, type, q, setQ, plat, customer, customers, parties },
    show: () => setOpen(true),
    close: () => setOpen(false),
    pickType: (t: string) => {
      setPicked(t)
      setQ('')
    },
    pickCustomer: (id: string) => {
      setChosen(id)
      setQ('')
    },
  }
}
export type ActPicker = ReturnType<typeof useActPicker>
