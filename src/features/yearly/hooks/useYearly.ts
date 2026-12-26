import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/yearly'
import type { SharedOrder, shareToSave } from '../lib/shares'
import type { Home } from '../lib/yearly'

/** The answer for a year with many production orders */
const LATER = 'The report is made in the background. You get a message when it is ready.'

export type Tab = 'YEARS' | 'SO_FAR' | 'SHARES' | 'REPORT'

/** The page YEARLY RECONCILIATION: what is read, and every change that can be made */
export function useYearly(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('YEARS')
  const [busy, setBusy] = useState(false)
  const [chosen, choose] = useState('')
  const [year, period, step] = [useWindow<Values>(), useWindow<Values>(), useWindow<Values>()]
  const version = useWindow<Values>()
  const share = useWindow<SharedOrder>()

  const load = useCallback(async () => {
    const { data: got, error } = await data.yearlyHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown; data?: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error, data: answer } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : recordOf<{ job?: string }>(answer)?.job ? LATER : done, !error)
    if (!error) await load()
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  return {
    ...{ db, home, why, load, tab, setTab, busy, flash, papers, choose, year, period, step, version, share },
    /** The year that is worked on: the chosen one, else the newest */
    at: home?.years.find(y => y.id === chosen) ?? home?.years[0],
    saveYear: (p: Values) => year.save(() => run(() => data.saveYear(db, p))),
    savePeriod: (p: Values) => period.save(() => run(() => data.savePeriod(db, p))),
    lock: (id: number, on: boolean, note = '') => run(() => data.lockPeriod(db, id, on, note)),
    make: (id: string, note = '') => run(() => data.makeReport(db, id, note)),
    makeAgain: (p: Values) => version.save(() => run(() => data.makeReport(db, p.id ?? '', p.note ?? ''))),
    saveStep: (p: Values) => step.save(() => run(() => data.reportStep(db, p))),
    undoStep: (report_id: string, code: string, note: string) =>
      run(() => data.reportStep(db, { report_id, step: code, note, undo: true })),
    saveShare: (p: ReturnType<typeof shareToSave>) => share.save(() => run(() => data.saveShare(db, p))),
    shareStep: (id: string, action: string, note = '') => run(() => data.shareStep(db, { id, action, note })),
    close: (id: string, on: boolean, note = '') => run(() => data.closeYear(db, id, on, note)),
  }
}
export type Loaded = ReturnType<typeof useYearly> & { home: Home }
