import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { pairHome, savePair } from '../data/claims'
import type { Pair, PairHome } from '../lib/pairs'

/** The tab WHAT GOES TOGETHER: read when it is opened */
export function usePairs(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<PairHome | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const pair = useWindow<Pair>()
  const load = useCallback(async () => {
    const { data, error } = await pairHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<PairHome>(data))
  }, [db])
  useEffect(() => void load(), [load])

  const save = (p: Pair) =>
    pair.save(async () => {
      setBusy(true)
      const { error } = await savePair(db, { id: p.id, answer: p.answer, why: p.why, source_id: p.source_id })
      setBusy(false)
      flash(error ? errMsg(error) : 'Saved', !error)
      if (!error) void load()
      return !error
    })
  return { home, why, load, busy, pair, save }
}
