'use client'
import { useState } from 'react'
import { errMsg } from '@/shared/ui/kit'
import type { Check, WaForm, WaSetup } from '../lib/waScreen'

/** The form that connects the ByKONSOL number: the server tests the keys with Meta and saves them only when they work */
export function useWaSetup(setup: WaSetup, onSaved: () => void) {
  const [f, setF] = useState<WaForm>({
    phone_id: setup.phone_id || '',
    account_id: setup.account_id || '',
    ...{ token: '', app_secret: '', pin: '' },
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [answer, setAnswer] = useState<{ saved: boolean; checks: Check[] } | null>(null)

  const save = async () => {
    setBusy(true)
    setErr('')
    setAnswer(null)
    try {
      const r = await fetch('/api/whatsapp/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(f),
      })
      const j = await r.json()
      if (!r.ok) setErr(j.error || 'Not saved')
      else {
        setAnswer(j)
        if (j.saved) {
          setF(v => ({ ...v, token: '', app_secret: '', pin: '' }))
          onSaved()
        }
      }
    } catch (e) {
      setErr(errMsg(e))
    }
    setBusy(false)
  }
  return { f, set: (k: keyof WaForm, v: string) => setF(x => ({ ...x, [k]: v })), busy, err, answer, save }
}
