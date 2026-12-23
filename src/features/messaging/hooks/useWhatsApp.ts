'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { myWhatsApp, waLinkStart, waSetAlerts, waUnlink, whatsAppMediaUrl, whatsAppMessages } from '../data/whatsapp'
import type { Linked, WaMessage, WaStatus } from '../lib/waScreen'

/** Whether WhatsApp works for the portal; for administrators also what was set up */
export function useWaStatus() {
  const [status, setStatus] = useState<WaStatus | null>(null)
  const reload = useCallback(
    () =>
      fetch('/api/whatsapp/status')
        .then(async r => (r.ok ? r.json() : Promise.reject(new Error('no answer'))))
        .then(setStatus)
        .catch(() => setStatus(s => s || { ready: false, number: null })),
    [],
  )
  useEffect(() => {
    reload()
  }, [reload])
  return { status, reload }
}

/** The WhatsApp messages the person may see */
export function useWhatsAppMessages({ flash }: { flash: (text: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [msgs, setMsgs] = useState<WaMessage[]>([])
  useEffect(() => {
    whatsAppMessages(supabase).then(({ data, error }) => {
      if (error) flash(errMsg(error), false)
      else setMsgs(rowsOf<WaMessage>(data))
    })
  }, [supabase, flash])
  const openFile = async (path: string) => {
    const { data, error } = await whatsAppMediaUrl(supabase, path)
    if (error || !data) flash('This file cannot be opened', false)
    else window.open(data.signedUrl, '_blank', 'noopener')
  }
  return { msgs, openFile }
}

/** The person's linked phone and the code that links a new one */
export function useWhatsApp({
  myId,
  status,
  flash,
}: {
  myId: string
  status: WaStatus | null
  flash: (text: string, ok?: boolean) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [mine, setMine] = useState<Linked | null>(null)
  const [phone, setPhone] = useState('')
  const [pending, setPending] = useState<{ code: string; phone: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadMine = useCallback(async () => {
    const { data, error } = await myWhatsApp(supabase, myId)
    if (error) return null // without an answer nothing is known: a linked phone stays shown
    const linked = recordOf<Linked>(data)
    setMine(linked)
    return linked
  }, [supabase, myId])
  useEffect(() => {
    loadMine()
  }, [loadMine])

  // While a code is waiting, check every 3 seconds whether WhatsApp confirmed it
  useEffect(() => {
    if (!pending) return
    const t = setInterval(async () => {
      const d = await loadMine()
      if (d?.phone === pending.phone) {
        setPending(null)
        flash('WhatsApp linked')
      }
    }, 3000)
    return () => clearInterval(t)
  }, [pending, loadMine, flash])

  const start = async () => {
    setBusy(true)
    const { data, error } = await waLinkStart(supabase, { p_phone: phone })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setPending({ code: data.code, phone: data.phone })
  }
  const unlink = async () => {
    if (!window.confirm('Unlink this WhatsApp? Alerts stop until it is linked again.')) return
    const { error } = await waUnlink(supabase)
    if (error) flash(errMsg(error), false)
    else {
      setMine(null)
      flash('WhatsApp unlinked')
    }
  }
  const setAlert = async (key: string, on: boolean) => {
    if (!mine) return
    const next = { ...mine.alerts, [key]: on }
    setMine({ ...mine, alerts: next })
    const { error } = await waSetAlerts(supabase, { p_alerts: next })
    if (error) {
      flash(errMsg(error), false)
      setMine(mine)
      loadMine()
    }
  }

  return {
    ...{ status, mine, phone, setPhone, pending, busy, start, unlink, setAlert },
    cancel: () => setPending(null),
  }
}
export type WhatsApp = ReturnType<typeof useWhatsApp>
