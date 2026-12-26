import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/jobs'
import { isOpen, type Home } from '../lib/jobs'

/** The page BACKGROUND WORK. While a report is in work, it is read again by itself. */
export function useJobs(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data: got, error } = await data.jobsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  useEffect(() => void load(), [load])
  const works = !!home?.reports.some(isOpen)
  useEffect(() => {
    if (!works) return
    const every = setInterval(() => void load(), 10_000)
    return () => clearInterval(every)
  }, [works, load])
  return {
    ...{ home, why, load, busy },
    step: async (id: string, action: 'STOP' | 'AGAIN') => {
      setBusy(true)
      const { error } = await data.jobStep(db, id, action)
      setBusy(false)
      flash(error ? errMsg(error) : 'Saved', !error)
      if (!error) await load()
    },
  }
}
export type Jobs = ReturnType<typeof useJobs>
