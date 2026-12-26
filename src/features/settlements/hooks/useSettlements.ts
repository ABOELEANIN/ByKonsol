import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/settlements'
import type { Home } from '../lib/settlements'

export type Tab = 'LIST' | 'FOUND' | 'RULES' | 'EXCEPTIONS'

/** The page CUSTOMS SETTLEMENTS: what is read, and every change that can be made */
export function useSettlements(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('LIST')
  const [busy, setBusy] = useState(false)
  const [shown, show] = useState('')
  const [form, step, rule] = [useWindow<Values>(), useWindow<Values>(), useWindow<Values>()]
  const [answer, seen, see] = [useWindow<Values>(), ...useState('')]

  const load = useCallback(async () => {
    const { data: got, error } = await data.settlementsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  return {
    ...{ home, why, load, tab, setTab, busy, papers, show, see, form, step, rule, answer, flash, change: run },
    /** The settlement whose window is open, as it is now */
    shown: home?.settlements.find(s => s.id === shown),
    /** The difference whose window is open, as it is now */
    seen: home?.found.find(f => f.id === seen),
    save: (p: Values) => form.save(() => run(() => data.saveSettlement(db, p))),
    press: (id: string, action: string, note = '') => run(() => data.settlementStep(db, { id, action, note })),
    saveStep: (p: Values) =>
      step.save(() => run(() => (p.action === 'PAY' ? data.paySettlement(db, p) : data.settlementStep(db, p)))),
    undoPayment: (id: number, note: string) => run(() => data.undoPayment(db, id, note)),
    saveAnswer: (p: Values) => answer.save(() => run(() => data.saveAnswer(db, p))),
    answerStep: (id: string, action: string, note = '') => run(() => data.answerStep(db, id, action, note)),
    ruleStep: (id: number, action: string, note = '') => run(() => data.ruleStep(db, id, action, note)),
    saveRule: (p: Values) => rule.save(() => run(() => data.saveRule(db, p))),
  }
}
export type Loaded = ReturnType<typeof useSettlements> & { home: Home }
