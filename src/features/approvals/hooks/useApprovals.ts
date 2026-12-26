import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/approvals'
import type { Decide, HandoverForm, Home } from '../lib/approvals'

export type Tab = 'waiting' | 'absence' | 'decided' | 'roles'

/** The page APPROVALS: what is read, and every change that can be made */
export function useApprovals(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('waiting')
  const [busy, setBusy] = useState(false)
  const [decision, handover] = [useWindow<Decide>(), useWindow<HandoverForm>()]

  const load = useCallback(async () => {
    const { data: answer, error } = await data.approvals(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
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
    ...{ home, why, load, tab, setTab, busy, decision, handover, flash },
    decide: ({ label: _l, ...d }: Decide) => decision.save(() => run(() => data.decide(db, d))),
    saveHandover: (f: HandoverForm) => handover.save(() => run(() => data.saveHandover(db, f))),
    endHandover: (id: string) => run(() => data.saveHandover(db, { end: id })),
    saveSetting: (remind: string, late: string) => run(() => data.saveSetting(db, Number(remind), Number(late))),
  }
}
export type Approvals = ReturnType<typeof useApprovals>
export type Loaded = Approvals & { home: Home }
