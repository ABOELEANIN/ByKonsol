import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { shipmentOrderDetails } from '../data/pages'
import type { LineOrder } from '../lib/board'

/** The orders of one shipment or request with their goods, read when its line is opened */
export function useLineOrders(id: string) {
  const [orders, setOrders] = useState<LineOrder[] | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const mine = latest()
    const answer = await shipmentOrderDetails(createClient(), id)
    if (!mine()) return
    setWhy(answer.error ? unread(answer) : '')
    if (!answer.error) setOrders(rowsOf<LineOrder>(answer.data))
  }, [id, latest])
  useEffect(() => {
    void load()
  }, [load])
  return { orders, why, load }
}
