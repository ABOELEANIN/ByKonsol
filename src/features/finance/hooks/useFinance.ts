import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import type { Json } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/finance'
import type { Figures, File, Home, Pay, Rules, ValueForm } from '../lib/finance'

export type Tab = 'FIGURES' | 'DECISIONS' | 'RULES'

/** CUSTOMS FINANCE: what is read, and every change that can be made */
export function useFinance(flash: (msg: string, ok?: boolean) => void, first?: string) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [rules, setRules] = useState<Rules | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('FIGURES')
  const [at, setAt] = useState(first ?? '')
  const figures = useWindow<Figures>()
  const pay = useWindow<Pay>()
  const value = useWindow<ValueForm>()
  const decision = useWindow<Values>()
  const rule = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.financeHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  const loadRules = useCallback(async () => {
    const { data: answer, error } = await data.financeRules(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setRules(recordOf<Rules>(answer))
  }, [db])
  const loadFile = useCallback(
    async (id: string) => {
      const { data: answer, error } = await data.financeFile(db, id)
      setWhy(error ? errMsg(error) : '')
      setFile(error ? null : recordOf<File>(answer))
    },
    [db],
  )
  useEffect(() => void load(), [load])
  useEffect(() => {
    if (tab === 'RULES') void loadRules()
  }, [tab, loadRules])
  useEffect(() => {
    setFile(null)
    if (at) void loadFile(at)
  }, [at, loadFile])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await Promise.all([load(), at && loadFile(at), tab === 'RULES' && loadRules()])
    return !error
  }
  const decide = (p: Json, done?: string) => run(() => data.saveDecision(db, p), done)
  return {
    ...{ home, rules, file, why, load, busy, tab, setTab, figures, pay, value, decision, rule, at },
    show: setAt,
    saveFigures: (f: Figures) => figures.save(() => run(() => data.saveFigures(db, f))),
    savePay: (f: Pay) => pay.save(() => run(() => data.savePayment(db, f))),
    undoPay: (id: string, note: string) => run(() => data.undoPayment(db, id, note), 'Taken back'),
    saveValue: ({ id, line, values, parts }: ValueForm) =>
      value.save(() => run(() => data.saveValue(db, { ...values, id, line, parts }))),
    removeValue: (id: string, line: string, note: string) =>
      run(() => data.saveValue(db, { id, line, remove: 'true', why: note }), 'Removed'),
    saveDecision: (v: Values) => decision.save(() => decide(v)),
    approve: (id: string) => decide({ id, action: 'APPROVE' }, 'Approved'),
    endDecision: (id: string, note: string) => decide({ id, action: 'END', why: note }, 'Ended'),
    saveRule: (v: Values) => rule.save(() => run(() => data.saveRule(db, v))),
  }
}
export type Work = ReturnType<typeof useFinance>
export type Loaded = Work & { home: Home }
