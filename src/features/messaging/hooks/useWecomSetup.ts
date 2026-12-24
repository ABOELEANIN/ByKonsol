'use client'
import { useCallback, useEffect, useState } from 'react'
import { errMsg } from '@/shared/ui/kit'
import type { SetupAccount, WecomForm, WecomStatus } from '../lib/wecomScreen'

/** Asks a route of this app; `error` is the sentence for the person. */
async function ask<T>(path: string, body?: object): Promise<{ data?: T; error?: string }> {
  try {
    const r = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    const j = await r.json()
    return r.ok ? { data: j as T } : { error: j.error || 'No answer' }
  } catch (e) {
    return { error: errMsg(e) }
  }
}

/** Whether WeCom is connected; for administrators also what was set up */
export function useWecomStatus() {
  const [status, setStatus] = useState<WecomStatus | null>(null)
  const [why, setWhy] = useState('')
  const reload = useCallback(async () => {
    const { data, error } = await ask<WecomStatus>('/api/wecom/status')
    setWhy(error || '')
    if (data) setStatus(data)
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  return { status, why, reload }
}

/** The form with the keys: the server tests them at WeCom and saves them only when they work */
export function useWecomKeys(status: WecomStatus, onSaved: () => Promise<void>) {
  const s = status.setup
  const [f, setF] = useState<WecomForm>({
    ...{ corp_id: s?.corp_id || '', relay_url: s?.relay_url || '' },
    ...{ secret: '', relay_key: '' },
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const save = async () => {
    setBusy(true)
    setErr('')
    setDone('')
    const { data, error } = await ask<{ connected: boolean }>('/api/wecom/setup', f)
    if (error) setErr(error)
    else {
      setF(v => ({ ...v, secret: '', relay_key: '' }))
      setDone(data?.connected ? 'Saved. WeCom is connected.' : 'Saved. Now paste the values below at WeCom.')
      await onSaved()
    }
    setBusy(false)
  }
  return { f, set: (k: keyof WecomForm, v: string) => setF(x => ({ ...x, [k]: v })), busy, err, done, save }
}

/** The customer service accounts at WeCom and the organization of each */
export function useWecomAccounts() {
  const [accounts, setAccounts] = useState<SetupAccount[] | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await ask<{ accounts: SetupAccount[] }>('/api/wecom/accounts')
    if (error) setErr(error)
    else setAccounts(data?.accounts || [])
  }, [])
  useEffect(() => {
    load()
  }, [load])
  const choose = async (open_kfid: string, organization_id: string) => {
    setBusy(open_kfid)
    setErr('')
    const { error } = await ask('/api/wecom/accounts', { open_kfid, organization_id })
    if (error) setErr(error)
    else await load()
    setBusy('')
  }
  return { accounts, err, busy, choose }
}
