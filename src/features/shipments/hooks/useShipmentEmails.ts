'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import {
  getEmailThreads,
  linkEmail,
  listAgentThreads,
  listEmailLinks,
  searchEmailThreads,
  takeOverEmail,
  unlinkEmail,
} from '../data/messages'
import {
  emailRows,
  threadIds,
  type AgentThread,
  type EmailLink,
  type EmailRow,
  type EmailThread,
} from '../lib/shipmentEmails'

type Flash = (m: string, ok?: boolean) => void

/** The e-mails of one shipment. When there is no answer, the ones that were shown stay. */
export function useShipmentEmails(shipmentId: string, flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [rows, setRows] = useState<EmailRow[] | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const round = useRef(0)

  const read = useCallback(async () => {
    const [links, agents] = await Promise.all([
      listEmailLinks(supabase, shipmentId),
      listAgentThreads(supabase, shipmentId),
    ])
    const l = (links.data || []) as EmailLink[]
    const a = (agents.data || []) as AgentThread[]
    const error = links.error || agents.error
    const ids = threadIds(l, a)
    if (error || !ids.length) return { error, rows: [] }
    const threads = await getEmailThreads(supabase, ids)
    return { error: threads.error, rows: emailRows(l, a, (threads.data || []) as EmailThread[]) }
  }, [supabase, shipmentId])

  const load = useCallback(async () => {
    const mine = ++round.current
    const answer = await read()
    if (mine !== round.current) return
    setFailed(answer.error ? errMsg(answer.error) : '')
    if (!answer.error) setRows(answer.rows)
  }, [read])
  useEffect(() => {
    load()
  }, [load])

  const link = async (t: EmailThread) => {
    setBusy(t.id)
    const { error } = await linkEmail(supabase, t.id, shipmentId)
    setBusy(null)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash('Linked. Every earlier and later email of this conversation is linked too', true)
    load()
    return true
  }
  const unlink = async (l: EmailLink) => {
    setBusy(l.id)
    const { error, data: count } = await unlinkEmail(supabase, l.thread_id, shipmentId)
    setBusy(null)
    if (error || !count) {
      flash(error ? errMsg(error) : 'Only the person who linked it, or an admin, can unlink this email', false)
      return
    }
    flash('Unlinked. The email stays in the Inbox', true)
    load()
  }
  const intervene = async (a: AgentThread) => {
    setBusy(a.id)
    const { error } = await takeOverEmail(supabase, a.id)
    setBusy(null)
    if (error) flash(errMsg(error), false)
    else router.push(`/inbox?thread=${a.thread_id}`)
  }
  return { rows, failed, busy, load, link, unlink, intervene }
}

export type ShipmentEmailsState = ReturnType<typeof useShipmentEmails>

/** The conversations that match the text, 250 ms after the last key; null while the first answer is on its way. */
export function useEmailSearch(q: string) {
  const supabase = useMemo(() => createClient(), [])
  const [found, setFound] = useState<EmailThread[] | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    let live = true
    const h = setTimeout(async () => {
      const { data, error } = await searchEmailThreads(supabase, q)
      if (!live) return
      setFailed(error ? errMsg(error) : '')
      setFound((data || []) as EmailThread[])
    }, 250)
    return () => {
      live = false
      clearTimeout(h)
    }
  }, [q, supabase])
  return { found, failed }
}
