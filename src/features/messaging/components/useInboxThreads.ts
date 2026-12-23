'use client'
// The list of e-mails of one tab and folder, with what the AI and the shipments have to do with them.
import { useCallback, useEffect, useRef, useState } from 'react'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import {
  agentThreadsOf,
  linkedThreads,
  openThreads,
  pendingAgentMail,
  recentMessageThreads,
  shipmentRefs,
} from '../data/reads'
import {
  receivedFilter,
  shipmentName,
  type Agent,
  type Box,
  type Folder,
  type Pending,
  type Thread,
} from '../lib/inbox'

export type Toast = (text: string, kind?: 'success' | 'error') => void

export function useInboxThreads({
  supabase,
  toast,
  boxes,
  scope,
  folder,
}: {
  supabase: Db
  toast: Toast
  boxes: Box[]
  scope: string
  folder: Folder
}) {
  const [threads, setThreads] = useState<Thread[]>([])
  const [loading, setLoading] = useState(true)
  const [linked, setLinked] = useState<Set<string>>(new Set())
  const [agents, setAgents] = useState<Map<string, Agent>>(new Map())
  const [pending, setPending] = useState<Map<string, Pending>>(new Map())
  const [refs, setRefs] = useState<Map<string, string>>(new Map())
  const round = useRef(0)

  const load = useCallback(async () => {
    if (!scope) return
    // show the list seen last time at once, then reload it
    const mine = ++round.current // a slower answer for a tab or folder that was left must not replace this list
    const late = () => mine !== round.current
    const lk = `inbox:${scope}:${folder}`
    const seen = await lastGet<Thread[]>(supabase, lk)
    if (late()) return
    if (seen) {
      setThreads(seen)
      setLoading(false)
    } else setLoading(true)
    let tq = openThreads(supabase)
    if (folder === 'inbox' || folder === 'sent') {
      // A thread is in Sent when one of its messages was sent from the mailbox; Inbox when one was received.
      // Threads moved to a folder leave the Inbox.
      let mq = recentMessageThreads(supabase)
      if (folder === 'sent') mq = mq.eq('is_sent', true)
      else mq = mq.or(receivedFilter(boxes))
      const { data: m, error: me } = await mq
      if (late()) return
      if (me) {
        toast(errMsg(me), 'error')
        setLoading(false)
        return
      }
      const ids = Array.from(new Set((m || []).map(r => r.thread_id)))
      if (!ids.length) {
        setThreads([])
        setLoading(false)
        lastPut(supabase, lk, [])
        return
      }
      tq = tq.in('id', ids.slice(0, 300))
      if (folder === 'inbox') tq = tq.is('folder_id', null)
    } else {
      tq = tq.eq('folder_id', folder)
    }
    if (scope === 'personal') tq = tq.not('user_mailbox_id', 'is', null)
    else if (scope !== 'all') tq = tq.eq('mailbox_id', scope)
    const { data, error } = await tq
    if (late()) return
    if (error) toast(errMsg(error), 'error')
    const list = (data || []) as Thread[]
    setThreads(list)
    setLoading(false)
    if (!error) lastPut(supabase, lk, list)
    if (list.length) {
      const ids = list.map(t => t.id)
      const [{ data: l }, { data: ag }] = await Promise.all([
        linkedThreads(supabase, ids),
        agentThreadsOf(supabase, ids),
      ])
      if (late()) return
      setLinked(new Set((l || []).map(r => r.thread_id)))
      const am = new Map<string, Agent>(((ag || []) as Agent[]).map(a => [a.thread_id, a]))
      setAgents(am)
      const aids = Array.from(am.values()).map(a => a.id)
      const sids = Array.from(
        new Set(
          Array.from(am.values())
            .map(a => a.shipment_id)
            .filter(Boolean),
        ),
      ) as string[]
      const [{ data: pd }, { data: sh }] = await Promise.all([
        aids.length ? pendingAgentMail(supabase, aids) : Promise.resolve({ data: [] }),
        sids.length ? shipmentRefs(supabase, sids) : Promise.resolve({ data: [] }),
      ])
      if (late()) return
      setPending(new Map(((pd || []) as Pending[]).map(p => [p.agent_thread_id, p])))
      setRefs(new Map((sh || []).map(r => [r.id, shipmentName(r)])))
    } else {
      setLinked(new Set())
      setAgents(new Map())
      setPending(new Map())
    }
  }, [supabase, folder, scope, boxes, toast])
  useEffect(() => {
    load()
  }, [load])
  // after waiting for the server: the list that is open by then, not the one that was open before
  const latest = useRef(load)
  latest.current = load
  const reload = useCallback(() => latest.current(), [])

  return {
    threads,
    setThreads,
    loading,
    setLoading,
    linked,
    setLinked,
    agents,
    setAgents,
    pending,
    setPending,
    refs,
    load: reload,
  }
}
export type InboxThreads = ReturnType<typeof useInboxThreads>
