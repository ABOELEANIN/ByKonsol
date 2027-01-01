import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/authorities'
import { type DayRule, type Home, type Scope, type Start, startToSave } from '../lib/authorities'

export type Tab = 'FLOWS' | 'OPEN' | 'EXEMPT' | 'CODES'
export type Units = { flow: string; line: string; name: string; model: string; most: number; numbers: string }

/** GOEIC AND NTRA: what is read, and every change that can be made */
export function useAuthorities(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [scope, setScope] = useState<Scope[] | null>(null)
  const [rules, setRules] = useState<DayRule[]>([])
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('FLOWS')
  const [at, setAt] = useState('')
  const start = useWindow<Start>()
  const step = useWindow<Values>()
  const days = useWindow<Values>()
  const exempt = useWindow<Values>()
  const code = useWindow<Values>()
  const units = useWindow<Units>()
  const rule = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.authorityHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  const loadCodes = useCallback(async () => {
    const [codes, last] = await Promise.all([data.authorityScope(db), data.dayList(db)])
    const error = codes.error ?? last.error
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setScope(rowsOf<Scope>(codes.data))
    setRules(rowsOf<DayRule>(last.data))
  }, [db])
  useEffect(() => void load(), [load])
  useEffect(() => {
    if (tab === 'CODES') void loadCodes()
  }, [tab, loadCodes])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await Promise.all([load(), tab === 'CODES' ? loadCodes() : undefined])
    return !error
  }
  async function openUnits(u: Omit<Units, 'numbers'>) {
    const { data: answer, error } = await data.units(db, u.flow, u.line)
    if (error) return flash(errMsg(error), false)
    units.open({ ...u, numbers: rowsOf<string>(answer).join('\n') })
  }
  return {
    ...{ home, scope, rules, rule, why, load, busy, tab, setTab, start, step, days, exempt, code, units, openUnits },
    /** The flow that is shown, as it is now */
    at: home?.cases?.find(c => c.id === at) ?? null,
    show: setAt,
    saveStart: (s: Start) =>
      start.save(async () => {
        const ok = await run(() => data.startFlow(db, startToSave(s)), 'Opened')
        if (ok) setAt(s.id)
        return ok
      }),
    saveStep: (v: Values) => step.save(() => run(() => data.saveStep(db, v))),
    takeBack: (step: number, note: string) => run(() => data.takeBack(db, step, note), 'Taken back'),
    saveDays: (v: Values) => days.save(() => run(() => data.saveDays(db, v))),
    saveExempt: (v: Values) => exempt.save(() => run(() => data.saveExempt(db, v))),
    endExempt: (id: string) => run(() => data.saveExempt(db, { end: id }), 'Ended'),
    saveCode: (v: Values) => code.save(() => run(() => data.saveScope(db, v))),
    saveRule: (v: Values) => rule.save(() => run(() => data.saveDayRule(db, v))),
    saveUnits: (u: Units) => units.save(() => run(() => data.saveUnits(db, u.flow, u.line, u.numbers))),
  }
}
export type Work = ReturnType<typeof useAuthorities>
export type Loaded = Work & { home: Home }
