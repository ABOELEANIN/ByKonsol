import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { useLocale } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/rules'
import { ruleToSave, type Home } from '../lib/rules'

export type Flash = (msg: string, ok?: boolean) => void

/** The register of the customs rules, and every change that can be made */
export function useRules(flash: Flash) {
  const db = useMemo(() => createClient(), [])
  const lang = useLocale()
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [at, open] = useState('')
  const form = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: got, error } = await data.ruleHome(db, lang)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db, lang])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (!error) await load()
    return !error
  }
  return {
    ...{ home, why, load, busy, at, open, form },
    save: (v: Values) => form.save(() => run(() => data.saveRule(db, ruleToSave(v)))),
    step: (version: string, action: string, note = '') => run(() => data.ruleStep(db, { version, action, note })),
  }
}
export type Loaded = ReturnType<typeof useRules> & { home: Home }
