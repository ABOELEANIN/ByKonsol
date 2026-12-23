'use client'
// The data behind the SESSIONS screen, read again every 30 seconds.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { sessionAdminEnd, sessionAdminList } from '../../data/admin'
import { shownUsers, totalsOf, type SessionLimits, type SessionUser, type SignOut } from '../../lib/sessions'

export function useSessions(flash: (message: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [users, setUsers] = useState<SessionUser[]>([])
  const [events, setEvents] = useState<SignOut[]>([])
  const [limits, setLimits] = useState<SessionLimits | null>(null)
  const [loading, setLoading] = useState(true)
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await sessionAdminList(supabase)
    setLoading(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setUsers((data?.users || []) as SessionUser[])
    setEvents((data?.events || []) as SignOut[])
    setLimits(data?.limits || null)
  }, [supabase, flash])
  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  async function endAll(u: SessionUser) {
    setBusy(true)
    const { error } = await sessionAdminEnd(supabase, { p_user: u.user_id })
    setBusy(false)
    setConfirm(null)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('All sessions ended')
    load()
  }

  return {
    ...{ events, limits, loading, onlyOpen, setOnlyOpen, q, setQ, open, setOpen, confirm, setConfirm, busy },
    ...{ load, endAll },
    rows: useMemo(() => shownUsers(users, q, onlyOpen), [users, q, onlyOpen]),
    totals: useMemo(() => totalsOf(users), [users]),
  }
}
export type Sessions = ReturnType<typeof useSessions>
