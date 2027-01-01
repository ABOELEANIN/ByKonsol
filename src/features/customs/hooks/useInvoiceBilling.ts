'use client'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { shipmentBilling } from '../data/customs'
import type { Inv } from '../lib/customs'
import { proposed, type Billing } from '../lib/invoiceBilling'

/** Who the orders of the chosen shipment say is on the invoice; a new invoice is filled in with it */
export function useInvoiceBilling(
  supabase: Db,
  shipment: string | null | undefined,
  setInv: Dispatch<SetStateAction<Inv | null>>,
) {
  const [answer, setAnswer] = useState<{ billing?: Billing; why?: string }>({})
  useEffect(() => {
    setAnswer({})
    if (!shipment) return
    let late = false
    void shipmentBilling(supabase, { p_shipment: shipment }).then(({ data, error }) => {
      if (late) return
      const billing = (data as Billing | null) ?? undefined
      setAnswer(error ? { why: errMsg(error) } : { billing })
      if (billing) setInv(d => d && proposed(d, shipment, billing))
    })
    return () => {
      late = true
    }
  }, [supabase, shipment, setInv])
  return answer
}
