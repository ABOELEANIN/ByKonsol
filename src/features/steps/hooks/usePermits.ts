import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/steps'
import type { Line, Permits } from '../lib/permits'

/** The permits, the goods they cover, and every change that can be made */
export function usePermits(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Permits | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [at, setAt] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const form = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: got, error } = await data.permitHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Permits>(got))
  }, [db])
  useEffect(() => void load(), [load])

  const readLines = useCallback(
    async (id: string) => {
      const { data: got, error } = await data.permitLines(db, id)
      if (error) return flash(errMsg(error), false)
      setLines(rowsOf<Line>(got))
    },
    [db, flash],
  )
  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await Promise.all([load(), at ? readLines(at) : undefined])
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  return {
    ...{ home, why, load, busy, at, lines, form, papers },
    open: (id: string) => {
      setLines([])
      setAt(id)
      if (id) void readLines(id)
    },
    save: (v: Values) => form.save(() => run(() => data.savePermit(db, v))),
    end: (id: string, note: string) => run(() => data.endPermit(db, id, note)),
    use: (p: { permit: string; line: string; quantity: string; key: string }) => run(() => data.usePermit(db, p)),
    back: (id: number, note: string) => run(() => data.takeBack(db, id, note), 'Taken back'),
  }
}
export type PermitWork = ReturnType<typeof usePermits>
export type LoadedPermits = PermitWork & { home: Permits }
