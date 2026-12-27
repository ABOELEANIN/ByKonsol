'use client'
// The list of e-mails of one tab and folder, with what the AI and the shipments have to do with them.
import { useCallback, useEffect, useRef, useState } from 'react'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import type { Db } from '@/infra/supabase/types'
import { inboxList, inboxMarks } from '../data/inboxList'
import type { Agent, Box, Folder, Pending, Thread } from '../lib/inbox'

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
  const [why, setWhy] = useState('')
  const [linked, setLinked] = useState<Set<string>>(new Set())
  const [agents, setAgents] = useState<Map<string, Agent>>(new Map())
  const [pending, setPending] = useState<Map<string, Pending>>(new Map())
  const [refs, setRefs] = useState<Map<string, string>>(new Map())
  const round = useRef(0)
  const asking = useRef(false) // the server has not answered with the list yet

  /** Shows the list seen last time at once; whether there was one */
  const showSeen = useCallback(
    async (key: string, late: () => boolean) => {
      const seen = await lastGet<Thread[]>(supabase, key)
      if (late()) return false
      if (seen) setThreads(seen)
      setLoading(!seen)
      return !!seen
    },
    [supabase],
  )

  // `quiet`: the list on the screen stays until the answer
  const load = useCallback(
    async (quiet = false) => {
      if (!scope) return
      setWhy('')
      asking.current = true
      const mine = ++round.current // a slower answer for a tab or folder that was left must not replace this list
      const late = () => mine !== round.current
      const lk = `inbox:${scope}:${folder}`
      const kept = quiet || (await showSeen(lk, late))
      if (late()) return
      const list = await inboxList(supabase, { scope, folder, boxes })
      if (late()) return
      asking.current = false
      setWhy(list.why)
      setLoading(false)
      if (list.why) {
        if (!kept) setThreads([]) // never the e-mails of the folder before
        return
      }
      setThreads(list.threads)
      lastPut(supabase, lk, list.threads)
      const marks = await inboxMarks(supabase, list.threads)
      if (late()) return
      if (marks.why) toast(marks.why, 'error')
      setLinked(marks.linked)
      setAgents(marks.agents)
      setPending(marks.pending)
      setRefs(marks.refs)
    },
    [supabase, folder, scope, boxes, toast, showSeen],
  )
  useEffect(() => {
    load()
  }, [load])
  // after waiting for the server: the list that is open by then, not the one that was open before
  const latest = useRef(load)
  latest.current = load
  const reload = useCallback(() => latest.current(), [])
  // a list asked for before an e-mail was moved, read or archived does not know it: it is asked for again
  const change: typeof setThreads = useCallback(next => {
    setThreads(next)
    if (asking.current) void latest.current(true)
  }, [])

  return {
    threads,
    setThreads: change,
    loading,
    setLoading,
    why,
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
