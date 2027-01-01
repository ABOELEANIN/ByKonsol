import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/rules'
import type { Answer } from '../lib/rules'
import type { Flash } from './useRules'

/** What the rules say about one customs file. `at` changes when the file was changed, and then they are asked again. */
export function useAnswer(file: string, at: object, flash: Flash) {
  const db = useMemo(() => createClient(), [])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data: got, error } = await data.ruleAnswers(db, file)
    setWhy(error ? errMsg(error) : '')
    if (!error) setAnswer(recordOf<Answer>(got))
  }, [db, file])
  useEffect(() => void load(), [load, at])
  async function keep() {
    setBusy(true)
    const { error } = await data.askRules(db, file)
    setBusy(false)
    flash(error ? errMsg(error) : 'The answer is kept with this file', !error)
    if (!error) await load()
  }
  return { answer, why, load, busy, keep }
}
