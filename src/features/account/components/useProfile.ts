'use client'
// The data behind MY PROFILE: the person's own details, and the change of the password.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { LEAKED_PASSWORD, leakedPassword } from '@/shared/lib/password'
import { errMsg } from '@/shared/ui/kit'
import { changeMyPassword, myProfile, myProfileSave } from '../data/account'
import { passwordProblem, type Profile } from '../lib/profile'

type Flash = (message: string, ok?: boolean) => void

export function useProfile(flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [p, setP] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)

  const fill = useCallback((d: Profile | null) => {
    setName(d?.full_name || '')
    setPhone(d?.phone || '')
  }, [])
  /** Reads the profile again. What is typed in MY DETAILS and not saved yet stays. */
  const read = useCallback(async () => {
    const { data, error } = await myProfile(supabase)
    setLoading(false)
    setWhy(error ? errMsg(error) : '')
    if (error) {
      flash(errMsg(error), false)
      return null
    }
    const d = data as Profile | null
    setP(d)
    return d
  }, [flash, supabase])
  const load = useCallback(async () => {
    const d = await read()
    if (d) fill(d)
  }, [read, fill])
  useEffect(() => {
    void load()
  }, [load])

  async function save() {
    setBusy(true)
    const { data, error } = await myProfileSave(supabase, { p_full_name: name, p_phone: phone })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    if (!data?.ok) return flash(data?.reason || 'Not saved', false)
    flash('Your details are saved')
    await load()
  }

  return {
    ...{ p, loading, why, load, name, setName, phone, setPhone, busy, read, save },
    dirty: !!p && (name.trim() !== (p.full_name || '') || phone.trim() !== (p.phone || '')),
    undo: () => fill(p),
    /** While acting as somebody else the page only shows. */
    readOnly: !!p?.acting,
  }
}
export type ProfileData = ReturnType<typeof useProfile>

export function useOwnPassword(flash: Flash, onChanged: () => void) {
  const supabase = useMemo(() => createClient(), [])
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [others, setOthers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)

  /** Changes it, and gives back what went wrong, or '' and whether other devices were signed out. */
  async function send(): Promise<{ wrong: string; ended?: boolean }> {
    if (await leakedPassword(next)) return { wrong: LEAKED_PASSWORD }
    const { data, error } = await changeMyPassword(supabase, {
      p_current: current,
      p_new: next,
      p_sign_out_others: others,
    })
    if (error) return { wrong: errMsg(error) }
    if (!data?.ok) return { wrong: data?.reason || 'Password not changed' }
    return { wrong: '', ended: others && !!data.ended }
  }
  async function change() {
    const problem = passwordProblem(current, next, again)
    if (problem) return setMessage({ text: problem, ok: false })
    setBusy(true)
    setMessage(null)
    const { wrong, ended } = await send()
    setBusy(false)
    if (wrong) return setMessage({ text: wrong, ok: false })
    setCurrent('')
    setNext('')
    setAgain('')
    setMessage({
      text: ended ? 'Password changed. Your other devices were signed out' : 'Password changed',
      ok: true,
    })
    flash('Password changed')
    onChanged()
  }

  return {
    ...{ current, setCurrent, next, setNext, again, setAgain, others, setOthers, busy, message, change },
    complete: !!current && !!next && !!again,
  }
}
