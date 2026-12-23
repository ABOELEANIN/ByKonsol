import { useEffect, useState } from 'react'
import { errMsg } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'
import { flowLock } from '../data/flow'
import type { Lock } from './flowShared'

/** One editor at a time: takes the workflow, keeps it while the page is open and gives it back. */
export function useFlowLock(p: {
  supabase: Db
  templateId: string
  load: () => Promise<void>
  flash: (msg: string, ok?: boolean) => void
}) {
  const { supabase, templateId, load, flash } = p
  const [lock, setLock] = useState<Lock | null>(null)
  useEffect(() => {
    let alive = true
    let mine = false
    const take = async () => {
      const { data, error } = await flowLock(supabase, { p_template: templateId, p_action: 'take' })
      if (!alive) return
      if (error) flash(errMsg(error), false) // asked again after 30 seconds
      if (!data) return
      const was = mine
      mine = !!(data as Lock).mine
      setLock(data as Lock)
      if (!mine || !was) load()
    }
    take()
    const iv = setInterval(take, 30000)
    const release = () => {
      if (mine) flowLock(supabase, { p_template: templateId, p_action: 'release' })
    }
    window.addEventListener('beforeunload', release)
    return () => {
      alive = false
      clearInterval(iv)
      window.removeEventListener('beforeunload', release)
      release()
    }
  }, [load, supabase, templateId, flash])

  async function takeOver() {
    if (!window.confirm(`Take over editing from ${lock?.by || 'the other person'}? Their next change will be refused.`))
      return
    const { data, error } = await flowLock(supabase, { p_template: templateId, p_action: 'force' })
    if (error) return flash(errMsg(error), false)
    setLock(data as Lock)
    load()
  }
  return { lock, ro: !lock?.mine, takeOver }
}
