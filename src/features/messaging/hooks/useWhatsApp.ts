'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { myWhatsApp, waLinkStart, waSetAlerts, waUnlink, whatsAppMediaUrl, whatsAppMessages } from '../data/whatsapp'
import type { Linked, WaMessage, WaStatus } from '../lib/waScreen'

/** The person's linked phone, the code that links a new one, and the messages they may see */
export function useWhatsApp({ myId, flash }: { myId: string; flash: (text: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [status, setStatus] = useState<WaStatus | null>(null)
  const [mine, setMine] = useState<Linked | null>(null)
  const [phone, setPhone] = useState('')
  const [pending, setPending] = useState<{ code: string; phone: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState<WaMessage[]>([])

  const loadMine = useCallback(async () => {
    const { data, error } = await myWhatsApp(supabase, myId)
    if (error) return null // without an answer nothing is known: a linked phone stays shown
    const linked = recordOf<Linked>(data)
    setMine(linked)
    return linked
  }, [supabase, myId])
  const loadMsgs = useCallback(async () => {
    const { data, error } = await whatsAppMessages(supabase)
    if (error) flash(errMsg(error), false)
    else setMsgs(rowsOf<WaMessage>(data))
  }, [supabase, flash])

  useEffect(() => {
    fetch('/api/whatsapp/status')
      .then(r => r.json())
      .then(setStatus)
      .catch(() => setStatus({ ready: false, number: null }))
    loadMine()
    loadMsgs()
  }, [loadMine, loadMsgs])

  // While a code is waiting, check every 3 seconds whether WhatsApp confirmed it
  useEffect(() => {
    if (!pending) return
    const t = setInterval(async () => {
      const d = await loadMine()
      if (d?.phone === pending.phone) {
        setPending(null)
        flash('WhatsApp linked')
        loadMsgs()
      }
    }, 3000)
    return () => clearInterval(t)
  }, [pending, loadMine, loadMsgs, flash])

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
  const openFile = async (path: string) => {
    const { data, error } = await whatsAppMediaUrl(supabase, path)
    if (error || !data) flash('This file cannot be opened', false)
    else window.open(data.signedUrl, '_blank', 'noopener')
  }

  return {
    ...{ status, mine, phone, setPhone, pending, busy, msgs, start, unlink, setAlert, openFile },
    cancel: () => setPending(null),
  }
}
export type WhatsApp = ReturnType<typeof useWhatsApp>
