import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { shipmentBoard } from '../data/board'
import { ORDERS, SHARED, type Board, type BoardQuery } from '../lib/board'

/** These tabs show another list than the shipments of the board */
const ELSEWHERE = [ORDERS, SHARED]

/** The address of the list, so that the menu marks the flow that shows and a link opens the same list again */
const addressOf = (tab: string, module: string) =>
  `/shipments?tab=${encodeURIComponent(tab)}${module && `&module=${module}`}`

type Asked = { find?: string; module?: string }

/** The page SHIPMENTS: the chosen tab, module, search and page, and which shipment is open. `first` comes with the page. */
export function useBoard(first: Board, wanted: string, moved: () => void, { find = '', module = '' }: Asked = {}) {
  const [board, setBoard] = useState(first)
  const [query, setQuery] = useState<BoardQuery>({ tab: first.tab, module, search: find, page: 1 })
  const [other, setOther] = useState(ELSEWHERE.includes(wanted) ? wanted : '')
  const [open, setOpen] = useState(() => first.rows.find(r => find && r.ref === find)?.id ?? '')
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useLatest()

  const read = useCallback(
    async (q: BoardQuery) => {
      const mine = latest()
      setBusy(true)
      const answer = await shipmentBoard(createClient(), q)
      if (!mine()) return null
      setBusy(false)
      setWhy(unread(answer))
      const now = recordOf<Board>(answer.data)
      if (now) setBoard(now)
      return now
    },
    [latest],
  )

  // a card that was saved asks the server for the page again: then the list is read again too
  const seen = useRef(first)
  const now = useRef({ query, open })
  now.current = { query, open }
  const again = useCallback(async () => {
    const { query: q, open: id } = now.current
    const got = await read(q)
    if (!got || !id || got.rows.some(r => r.id === id)) return
    setOpen('')
    moved()
  }, [read, moved])
  useEffect(() => {
    if (seen.current === first) return
    seen.current = first
    if (module === now.current.query.module) return void again()
    // the menu asked for another flow: the page has read its list already
    setBoard(first)
    setQuery({ tab: first.tab, module, search: '', page: 1 })
    setOther('')
    setOpen('')
  }, [first, again, module])

  /** Another tab, filter or page; a search waits until the person stops typing */
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const ask = (more: Partial<BoardQuery>) => {
    const q = { ...query, page: 1, ...more }
    if (more.module !== undefined) window.history.replaceState(null, '', addressOf(other || q.tab, q.module))
    setQuery(q)
    setOpen('')
    clearTimeout(typing.current)
    typing.current = setTimeout(() => void read(q), more.search === undefined ? 0 : 300)
  }
  useEffect(() => () => clearTimeout(typing.current), [])
  const go = (tab: string) => {
    window.history.replaceState(null, '', addressOf(tab, query.module))
    const elsewhere = ELSEWHERE.includes(tab)
    setOther(elsewhere ? tab : '')
    if (!elsewhere) ask({ tab })
  }

  return {
    ...{ board, query, busy, why, again, ask, go, open },
    tab: other || query.tab,
    toggle: (id: string) => setOpen(open === id ? '' : id),
  }
}
export type BoardState = ReturnType<typeof useBoard>
