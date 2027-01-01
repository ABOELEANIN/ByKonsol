import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import type { Json } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/reconciliation'
import type { Home } from '../lib/reconciliation'

/** CUSTOMS RECONCILIATION: what is read, and the statement of the bank */
export function useReconciliation(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [closed, setClosed] = useState(false)
  const statement = useWindow<Values>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.reconciliation(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  /** True when it is stored */
  async function run(p: Json, done: string) {
    setBusy(true)
    const { error } = await data.saveStatement(db, p)
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  return {
    ...{ home, why, load, busy, code, setCode, closed, setClosed, statement },
    save: (v: Values) => statement.save(() => run(v, 'Saved')),
    undo: (id: string, note: string) => run({ id, undo: note }, 'Taken back'),
  }
}
export type Loaded = ReturnType<typeof useReconciliation> & { home: Home }
