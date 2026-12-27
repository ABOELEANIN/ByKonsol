import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { issuedQueue, orderQueue } from '../data/goods'
import type { Queue } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

/** The lines of approved orders that match a search, a hundred at a time; with `party`, only those of this vendor or customer; `issued`: those issued to mine */
export function useQueue(kind: OrderKind, show: string, search: string, page: number, party = '', issued = false) {
  const [queue, setQueue] = useState<Queue | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const mine = latest()
    const answer = await (issued ? issuedQueue : orderQueue)(createClient(), { kind, show, search, page, party })
    if (!mine()) return
    setWhy(unread(answer))
    setQueue(recordOf<Queue>(answer.data))
  }, [kind, show, search, page, party, issued, latest])
  useEffect(() => {
    const soon = setTimeout(() => void load(), search ? 300 : 0)
    return () => clearTimeout(soon)
  }, [load, search])
  // the answer of the other kind of orders is not shown while this one is on its way
  return { queue: queue?.kind === kind ? queue : null, why, load }
}
