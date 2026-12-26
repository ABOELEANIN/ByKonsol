import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/compliance'
import type { FullRun, Home } from '../lib/evidence'

export type Tab = 'TESTS' | 'EVIDENCE' | 'RUNS' | 'DEFECTS' | 'RULES' | 'HISTORY' | 'RIGHTS'
const open = (home: Home | null) => home?.runs.find(r => r.status === 'QUEUED' || r.status === 'RUNNING')

/** The page COMPLIANCE TESTS: what is read, and everything that can be asked for */
export function useCompliance(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('TESTS')
  const [busy, setBusy] = useState(false)
  const [run, setRun] = useState<FullRun | null>(null)
  /** The one test somebody asked to see, or all of the run */
  const [only, setOnly] = useState('')

  const load = useCallback(async () => {
    const { data: got, error } = await data.complianceHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  useEffect(() => void load(), [load])

  /** One run with everything that was read back */
  const read = useCallback(
    async (id: string) => {
      const { data: got, error } = await data.complianceRun(db, id)
      if (error) flash(errMsg(error), false)
      return error ? null : recordOf<FullRun>(got)
    },
    [db, flash],
  )
  const show = async (id: string, test = '') => {
    setOnly(test)
    setRun(await read(id))
    setTab('EVIDENCE')
  }
  // a run goes on without this page; while it does, its progress is read again
  const going = open(home)
  const shownRun = run && going?.id === run.id ? run.id : null
  useEffect(() => {
    if (!going) return
    const timer = setInterval(() => {
      void load()
      if (shownRun) void read(shownRun).then(setRun)
    }, 5000)
    return () => clearInterval(timer)
  }, [going, load, read, shownRun])

  /** Runs one change and tells how it ended; true when it is stored */
  async function change(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    if (!error && run) setRun(await read(run.id))
    return !error
  }
  return {
    ...{ home, why, load, tab, setTab, busy, run, only, show, read, going },
    ask: (kind: string, what = '') => change(() => data.askRun(db, kind, what), 'The run was asked for'),
    stop: (id: string) => change(() => data.stopRun(db, id), 'The run was stopped'),
    review: (id: string, accept: boolean, note: string) => change(() => data.reviewRun(db, id, accept, note)),
    reset: (reason: string) =>
      change(() => data.resetDemo(db, reason), 'The demo data was reset. The evidence was kept.'),
    exported: (id: string, format: string) => data.noteExport(db, id, format),
    saveDefect: (p: Record<string, string | boolean>) => change(() => data.saveDefect(db, p)),
    give: (person: string, what: string, on: boolean) => change(() => data.giveRight(db, person, what, on)),
    flash,
  }
}
export type Loaded = ReturnType<typeof useCompliance> & { home: Home }
