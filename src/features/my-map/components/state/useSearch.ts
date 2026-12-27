import { useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { mapOrderSearch, myMapFind } from '../../data/map'
import type { MapData, Ship } from '../../lib/mapLib'
import { findsOf, orderWords, type OrderFinds, type OrderRow } from '../../lib/orderSearch'

const TYPING_MS = 300
/** Two letters are in too many numbers */
const LONG_ENOUGH = 3
const NO_ORDERS: OrderFinds = new Map()
const NO_SHIPS: Ship[] = []

type Answer = { data: unknown; error: { message: string } | null }
type Ask<T> = { none: T; ask: () => PromiseLike<Answer>; read: (data: unknown) => T; setErr: (message: string) => void }

/** Asks the database once the typing stops; an empty key asks nothing */
function useAnswer<T>(key: string, { none, ...now }: Ask<T>) {
  const [got, setGot] = useState({ key: '', value: none })
  const how = useRef(now)
  how.current = now
  useEffect(() => {
    if (!key) return
    let off = false
    const t = setTimeout(async () => {
      const { ask, read, setErr } = how.current
      const { data, error } = await Promise.resolve(ask()).catch((e: unknown) => ({
        data: null,
        error: { message: errorText(e) },
      }))
      if (off) return
      if (error) setErr(error.message)
      setGot({ key, value: read(data) })
    }, TYPING_MS)
    return () => {
      off = true
      clearTimeout(t)
    }
  }, [key])
  // the answer before stays while the next one is on its way, so the list does not flicker
  return { value: key ? got.value : none, pending: !!key && got.key !== key }
}

/** The search box, and what the database finds beyond the shipments of the map: orders, and shipments delivered long ago */
export function useSearch(supabase: Db, company: string, setErr: (message: string) => void) {
  const [q, setQ] = useState('')
  const words = orderWords(q)
  const key = words.length ? `${company}|${words.join(' ')}` : ''
  const orders = useAnswer(key, {
    none: NO_ORDERS,
    ask: () =>
      mapOrderSearch(supabase, {
        p_words: words,
        p_company: company || undefined,
        p_lang: document.documentElement.lang || 'en',
      }),
    read: data => findsOf(words, rowsOf<OrderRow>(data)),
    setErr,
  })
  const delivered = useAnswer(words.some(w => w.length >= LONG_ENOUGH) ? key : '', {
    none: NO_SHIPS,
    ask: () => myMapFind(supabase, { p_company: company || undefined, p_routes: false, p_find: words }),
    read: data => rowsOf<Ship>((data as MapData | null)?.shipments),
    setErr,
  })
  return {
    ...{ q, setQ },
    orders: orders.value,
    delivered: delivered.value,
    searchPending: orders.pending || delivered.pending,
  }
}
export type Search = ReturnType<typeof useSearch>
