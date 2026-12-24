'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf, unread } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import {
  amIPlatformAdmin,
  emailDisconnect,
  emailSyncNow,
  googleOauthStatus,
  microsoftOauthStatus,
} from '../data/messaging'
import { companyDepartments, companyFunctions, companyMailboxes, myMailbox } from '../data/reads'
import type { Dept, Func, Kind, Mailbox } from '../lib/emailSetup'

type Flash = (text: string, ok?: boolean) => void

/** Which sign-ins are set up, and whether this person may set them up */
export function useSignIns(flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [google, setGoogle] = useState<{ ready: boolean; client_id: string | null }>({ ready: false, client_id: null })
  const [microsoft, setMicrosoft] = useState<{ ready: boolean; client_id: string | null }>({
    ready: false,
    client_id: null,
  })
  const [platformAdmin, setPlatformAdmin] = useState(false)
  const loadGoogle = useCallback(async () => {
    const answers = await Promise.all([
      googleOauthStatus(supabase),
      microsoftOauthStatus(supabase),
      amIPlatformAdmin(supabase),
    ])
    const why = unread(...answers)
    if (why) return flash(why, false) // not known is not the same as "not set up"
    const [{ data: g }, { data: ms }, { data: pa }] = answers
    setGoogle({ ready: !!g?.ready, client_id: g?.client_id || null })
    setMicrosoft({ ready: !!ms?.ready, client_id: ms?.client_id || null })
    setPlatformAdmin(!!pa)
  }, [supabase, flash])
  useEffect(() => {
    loadGoogle()
  }, [loadGoogle])
  // Back from Google: say how it went, then tidy the address bar.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const ok = q.get('google') || q.get('oauth_ok'),
      bad = q.get('google_error') || q.get('oauth_error'),
      via = q.get('google') ? 'Google' : q.get('via') || 'sign-in'
    if (!ok && !bad) return
    if (ok) flash(`${ok} connected with ${via}. The first sync has started.`)
    else flash(bad!, false)
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
  }, [flash])

  return { google, microsoft, platformAdmin, reload: loadGoogle }
}

/** The person's own mailbox and those of the functions of the organization */
export function useMailboxes({
  companyId,
  isCompanyAdmin,
  flash,
}: {
  companyId: string
  isCompanyAdmin: boolean
  flash: Flash
}) {
  const supabase = useMemo(() => createClient(), [])
  const [personal, setPersonal] = useState<Mailbox | null>(null)
  const [shared, setShared] = useState<Mailbox[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [funcs, setFuncs] = useState<Func[]>([])
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  /** Read at least once: before that nobody knows whether a mailbox is connected. */
  const [known, setKnown] = useState(false)
  const round = useRef(0)

  const load = useCallback(async () => {
    const mine = ++round.current
    const [p, m, d, f] = await Promise.all([
      myMailbox(supabase),
      ...(isCompanyAdmin
        ? ([
            companyMailboxes(supabase, companyId),
            companyDepartments(supabase, companyId),
            companyFunctions(supabase, companyId),
          ] as const)
        : ([null, null, null] as const)),
    ])
    if (mine !== round.current) return
    setLoading(false)
    const failed = unread(...[p, m, d, f].filter(a => a !== null))
    setWhy(failed)
    if (failed) return
    setKnown(true)
    setPersonal(recordOf<Mailbox>(p.data))
    setShared(rowsOf<Mailbox>(m?.data))
    setDepts(d?.data || [])
    setFuncs(f?.data || [])
  }, [supabase, companyId, isCompanyAdmin])
  useEffect(() => {
    load()
  }, [load])
  // refresh while a first sync is running
  useEffect(() => {
    const busy = [personal, ...shared].some(m => m?.is_active && m.sync_status === 'pending')
    if (!busy) return
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [personal, shared, load])

  return {
    ...{ personal, shared, depts, funcs, loading, why, known, load },
    syncNow: async (kind: Kind, id: string) => {
      const { error } = await emailSyncNow(supabase, { p_kind: kind, p_mailbox: id })
      if (error) return flash(errMsg(error), false)
      flash('Sync started. New mail appears within a minute.')
      setTimeout(load, 15000)
    },
    disconnect: async (kind: Kind, id: string) => {
      const { error } = await emailDisconnect(supabase, { p_kind: kind, p_mailbox: id })
      if (error) return flash(errMsg(error), false)
      flash('Mailbox disconnected')
      load()
    },
  }
}
