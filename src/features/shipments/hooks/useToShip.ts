import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread, whyNot } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { ordersToShip, saveReadyDay } from '../data/board'
import type { ToShip, ToShipOrder, ToShipQuery } from '../lib/toShip'

/** How many orders each readiness group has under the filters of the page. `first` comes with the page. */
export function useToShip(first: ToShip | null, { module, search }: ToShipQuery) {
  const [counts, setCounts] = useState(first)
  const [why, setWhy] = useState('')
  // the filters that the numbers belong to; `turn` goes up when a day was saved, and the open groups read again
  const [asked, setAsked] = useState({ module, search, turn: 0 })
  const latest = useLatest()
  const read = useCallback(
    async (q: ToShipQuery) => {
      const mine = latest()
      const answer = await ordersToShip(createClient(), q)
      if (!mine()) return
      setWhy(unread(answer))
      const now = recordOf<ToShip>(answer.data)
      if (now) setCounts(now)
      setAsked(a => ({ ...q, turn: a.turn + 1 }))
    },
    [latest],
  )
  const seen = useRef({ module, search })
  useEffect(() => {
    if (seen.current.module === module && seen.current.search === search) return
    const typing = setTimeout(() => {
      seen.current = { module, search }
      void read({ module, search })
    }, 300)
    return () => clearTimeout(typing)
  }, [module, search, read])
  return { counts, why, asked, again: () => read({ module, search }) }
}
export type ToShipState = ReturnType<typeof useToShip>

/** The orders of one opened group, 25 at a time */
export function useReadyGroup(group: string, { module, search }: ToShipQuery) {
  const [rows, setRows] = useState<ToShipOrder[] | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(
    async (page: number) => {
      const mine = latest()
      const answer = await ordersToShip(createClient(), { module, search }, group, page)
      if (!mine()) return
      setWhy(unread(answer))
      const got = recordOf<ToShip>(answer.data)?.rows
      if (got) setRows(had => (page === 1 ? got : [...(had ?? []), ...got]))
    },
    [group, module, search, latest],
  )
  useEffect(() => {
    void load(1)
  }, [load])
  return { rows, why, load }
}

/** Saves the readiness day of one order; gives back why it could not be saved */
export const keepReadyDay = async (order: string, day: string) =>
  whyNot(await saveReadyDay(createClient(), order, day || null))
