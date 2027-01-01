import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import type { Json } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/disputes'
import { type Home, type Tab, TABS } from '../lib/disputes'

/** COMPLIANCE & DISPUTES: what is read, and every change that can be made */
export function useRegister(flash: (msg: string, ok?: boolean) => void, first?: string) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<Tab>(TABS.find(t => t === first) ?? 'REGISTER')
  const [kind, setKind] = useState('')
  const [at, setAt] = useState('')
  const dispute = useWindow<Values>()
  const step = useWindow<Values>()
  const finding = useWindow<Values>()
  const done = useWindow<Values>()
  const mandate = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.registerHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, said = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : said, !error)
    if (!error) await load()
    return !error
  }
  const change = (p: Json, said?: string) => run(() => data.saveFinding(db, p), said)
  return {
    ...{ home, why, load, busy, tab, setTab, kind, setKind, at, setAt, dispute, step, finding, done, mandate },
    saveDispute: (v: Values) => dispute.save(() => run(() => data.saveDispute(db, v))),
    saveStep: (v: Values) => step.save(() => run(() => data.saveStep(db, v))),
    saveFinding: (v: Values) => finding.save(() => change(v)),
    saveDone: (v: Values) => done.save(() => change({ ...v, action: 'DONE' }, 'Done')),
    saveMandate: (v: Values) => mandate.save(() => run(() => data.saveMandate(db, v))),
    removeMandate: (id: string, note: string) =>
      run(() => data.saveMandate(db, { id, action: 'REMOVE', why: note }), 'Removed'),
    openFinding: (id: string) => change({ id, action: 'OPEN' }, 'Open again'),
    removeFinding: (id: string, note: string) => change({ id, action: 'REMOVE', why: note }, 'Removed'),
  }
}
export type Loaded = ReturnType<typeof useRegister> & { home: Home }
