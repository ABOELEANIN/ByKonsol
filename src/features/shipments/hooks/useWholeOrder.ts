import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { needed, recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { issuedQueue, orderQueue } from '../data/goods'
import { MOST_LINES, type Queue, type QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

/** All lines of one order that are still free, also those the list does not show; one more than a shipment takes at most */
async function freeLines(kind: OrderKind, order: string, issued: boolean) {
  const read = issued ? issuedQueue : orderQueue
  const lines: QueueLine[] = []
  for (let page = 1; lines.length <= MOST_LINES; page++) {
    const answer = await read(createClient(), { kind, show: 'READY', order, page })
    const queue = recordOf<Queue>(needed(answer))
    lines.push(...(queue?.lines ?? []))
    if (!queue?.lines.length || lines.length >= queue.total) break
  }
  return lines
}

/** Takes a whole order: `done` gets everything of it that is still free */
export function useWholeOrder(kind: OrderKind, done: (lines: QueueLine[]) => void, issued = false) {
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  async function take(order: string) {
    setBusy(true)
    setWhy('')
    try {
      const lines = await freeLines(kind, order, issued)
      if (lines.length) done(lines)
    } catch (e) {
      setWhy(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, why, take }
}
