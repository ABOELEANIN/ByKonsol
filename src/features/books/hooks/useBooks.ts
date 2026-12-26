import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/books'
import type { Difference, Home } from '../lib/books'

export type Tab = 'PARTS' | 'DIFFERENCES' | 'RULES'

/** The page CHECK AGAINST THE BOOKS: what is read, and every change that can be made */
export function useBooks(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('PARTS')
  const [busy, setBusy] = useState(false)
  const [rule, posting] = [useWindow<Values>(), useWindow<Values>()]

  const load = useCallback(async () => {
    const { data: got, error } = await data.booksHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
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
    ...{ home, why, load, tab, setTab, busy, rule, posting },
    saveRule: (v: Values) => rule.save(() => run(() => data.saveRule(db, v))),
    ruleStep: (id: string, action: string, note = '') => run(() => data.ruleStep(db, { id, action, note })),
    book: (d: Difference) => run(() => data.bookDifference(db, { settlement_id: d.settlement_id, source: d.source })),
    entryStep: (id: string, action: string, note = '') => run(() => data.entryStep(db, { id, action, note })),
    savePosting: (v: Values) => posting.save(() => run(() => data.entryStep(db, { ...v, action: 'POSTED' }))),
  }
}
export type Loaded = ReturnType<typeof useBooks> & { home: Home }
