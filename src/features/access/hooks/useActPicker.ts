import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsCustomers, actAsPartiesForV2, actAsPartiesV2 } from '../data/access'
import { ACT_OPEN, type ActAsState } from '../components/actAsShared'
import { useAnswer } from './useAnswer'

/** The kind of organization and the customer the window starts with */
const startOf = (st: ActAsState | null) => ({
  plat: !!st?.platform,
  type: st?.types?.[0] || (st?.internal_ok ? 'INT' : ''),
  customer: st?.manager_customer_id || st?.customer_id,
})

/** Internal User (INT) is not acting for an organization: there is nothing to list. The portal has to choose a customer first. */
const hasParties = (type: string, customer: string) => !!type && type !== 'INT' && !!customer

/** The Portal Customers to choose from; the first one until somebody chose */
function useCustomer(supabase: ReturnType<typeof createClient>, on: boolean, chosen: string | null | undefined) {
  const ask = useCallback(() => actAsCustomers(supabase), [supabase])
  const customers = useAnswer(on ? ask : null)
  return { customers, customer: chosen || customers.rows?.[0]?.customer_id || '' }
}

/** What is chosen in the ACT AS window: the Portal Customer, the kind of organization and the search, with the lists they give */
export function useActPicker(st: ActAsState | null) {
  const [supabase] = useState(() => createClient())
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState('')
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState('')
  const start = startOf(st)
  const { plat } = start
  const type = picked || start.type

  const { customers, customer } = useCustomer(supabase, open && plat, chosen || start.customer)

  const askParties = useCallback(
    () =>
      plat
        ? actAsPartiesForV2(supabase, { p_customer: customer, p_type: type, p_q: q || null })
        : actAsPartiesV2(supabase, { p_type: type, p_q: q || null }),
    [supabase, plat, customer, type, q],
  )
  const listed = open && hasParties(type, plat ? customer : 'own')
  const parties = useAnswer(listed ? askParties : null, 250)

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
