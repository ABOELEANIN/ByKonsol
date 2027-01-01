import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/settlements'
import { toSend, type ExceptionsHome } from '../lib/exceptions'
import type { Loaded } from './useSettlements'

/** What it takes from the page around it: not the settlements, which are there only with Customs */
export type Page = Pick<Loaded, 'change' | 'busy' | 'flash'>
/** The tab EXCEPTIONS: read when it is opened. A change runs through the page, so the settlements are read again too. */
export function useExceptions({ change, busy, flash }: Page) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<ExceptionsHome | null>(null)
  const [why, setWhy] = useState('')
  const form = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: got, error } = await data.exceptionsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<ExceptionsHome>(got))
  }, [db])
  useEffect(() => void load(), [load])

  async function run(call: () => PromiseLike<{ error: unknown }>, done?: string) {
    const stored = await change(call, done)
    if (stored) await load()
    return stored
  }
  return {
    ...{ home, why, load, busy, form },
    papers: usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run }),
    save: (v: Values) => form.save(() => run(() => data.saveException(db, toSend(v)))),
    step: (id: string, action: string, note = '') => run(() => data.exceptionStep(db, { id, action, note })),
  }
}
export type Exceptions = ReturnType<typeof useExceptions> & { home: ExceptionsHome }
