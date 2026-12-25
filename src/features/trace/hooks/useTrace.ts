import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/trace'
import type { ExportTrace, Home, LotTrace } from '../lib/trace'

export type Tab = 'LOTS' | 'EXPORTS' | 'BALANCES'
/** What is shown in the window: a lot or an export */
type Shown = { lot: LotTrace } | { exported: ExportTrace }

/** The page MATERIAL TRACE only reads: nothing is changed here */
export function useTrace(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('LOTS')
  const [typed, type] = useState('')
  const [find, setFind] = useState('')
  const [shown, setShown] = useState<Shown | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data: got, error } = await data.traceHome(db, find)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db, find])
  useEffect(() => void load(), [load])

  async function open<T extends object>(
    ask: () => PromiseLike<{ data: unknown; error: unknown }>,
    show: (got: T) => Shown,
  ) {
    setBusy(true)
    const { data: got, error } = await ask()
    setBusy(false)
    const record = recordOf<T>(got)
    if (error || !record) flash(errMsg(error), false)
    else setShown(show(record))
  }
  return {
    ...{ home, why, load, tab, setTab, typed, type, shown, busy, flash },
    look: () => setFind(typed.trim()),
    close: () => setShown(null),
    showLot: (item: string, lot: string) =>
      open<LotTrace>(
        () => data.traceLot(db, item, lot),
        lotTrace => ({ lot: lotTrace }),
      ),
    showExport: (id: number) =>
      open<ExportTrace>(
        () => data.traceExport(db, id),
        exported => ({ exported }),
      ),
  }
}
export type Trace = ReturnType<typeof useTrace> & { home: Home }
