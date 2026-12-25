import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/origin'
import type { RuleBook, RuleForm } from '../lib/rules'

/** The tab AGREEMENT RULES: read when it is opened, and changed by a portal admin */
export function useRules(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [book, setBook] = useState<RuleBook | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useWindow<RuleForm>()
  const load = useCallback(async () => {
    const { data: answer, error } = await data.ruleBook(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setBook(recordOf<RuleBook>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  const save = (f: RuleForm) =>
    form.save(async () => {
      setBusy(true)
      const { error } = await data.saveRule(db, f)
      setBusy(false)
      flash(error ? errMsg(error) : 'Saved', !error)
      if (!error) void load()
      return !error
    })
  return { book, why, load, busy, form, save }
}
export type RulesPage = ReturnType<typeof useRules>
