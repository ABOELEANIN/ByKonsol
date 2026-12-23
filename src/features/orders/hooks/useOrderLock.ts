'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { closeOrderEdit, keepOrderEdit, listOrderEditors, openOrderEdit } from '../data/editLock'
import type { OrderKind } from '../lib/ordersExcel'

const EVERY = 30_000
/** Without a key or a click for this long, the screen stops holding the order, so nobody blocks it over lunch. */
const IDLE = 15 * 60_000

/**
 * One person at a time edits an order: the first one who opens it (public.fn_order_edit_*). The database refuses the others too;
 * this hook opens, keeps and closes the hold of this screen, and knows which orders other people have open.
 */
export function useOrderLock(db: Db, kind: OrderKind, company: string, editable: boolean) {
  const [others, setOthers] = useState<ReadonlyMap<string, string>>(new Map())
  const [lost, setLost] = useState(false)
  const held = useRef<{ id: string; token: string } | null>(null)
  const lastActive = useRef(0)

  const refresh = useCallback(async () => {
    if (!editable) return setOthers(new Map())
    const { data } = await listOrderEditors(db, { p_kind: kind, p_company: company })
    if (data) setOthers(new Map(data.map(e => [e.order_id || '', e.name || ''])))
  }, [db, kind, company, editable])

  /** False when another person opened or changed the order in the meantime. Without a connection it stays as it is. */
  const keep = useCallback(async () => {
    const h = held.current
    if (!h) return true
    const { data, error } = await keepOrderEdit(db, { p_id: h.id, p_token: h.token })
    if (error || held.current !== h) return true
    setLost(!data)
    return !!data
  }, [db])

  /** An empty answer: the order is yours now. Otherwise the name of the person who has it open, or an error. */
  const open = useCallback(
    async (id: string): Promise<{ error?: string; heldBy?: string }> => {
      const { data, error } = await openOrderEdit(db, { p_kind: kind, p_id: id })
      if (error) return { error: error.message }
      const answer = data as { token?: string; name?: string }
      if (!answer.token) {
        refresh()
        return { heldBy: answer.name || '' }
      }
      held.current = { id, token: answer.token }
      lastActive.current = Date.now()
      setLost(false)
      return {}
    },
    [db, kind, refresh],
  )

  const close = useCallback(async () => {
    const h = held.current
    held.current = null
    setLost(false)
    // eslint-disable-next-line local/answer-read -- a lock that is not given back ends by itself
    if (h) await closeOrderEdit(db, { p_id: h.id, p_token: h.token })
  }, [db])

  useEffect(() => {
    refresh()
    const tick = () => {
      if (held.current && Date.now() - lastActive.current < IDLE) keep()
      if (document.visibilityState === 'visible') refresh()
    }
    const active = () => {
      const away = Date.now() - lastActive.current >= IDLE
      lastActive.current = Date.now()
      if (away) keep()
    }
    const timer = setInterval(tick, EVERY)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pointerdown', active)
    window.addEventListener('keydown', active)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pointerdown', active)
      window.removeEventListener('keydown', active)
    }
  }, [refresh, keep])

  // leaving the page gives the order back
  useEffect(() => () => void close(), [close])

  return { others, lost, open, keep, close }
}
