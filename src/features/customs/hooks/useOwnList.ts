import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'

/** A tab with its own list, read when the tab is opened. `after` = what else has to be read again after a change. */
export function useOwnList<Home extends object, Form>(
  read: (db: Db) => PromiseLike<{ data: unknown; error: unknown }>,
  flash: (msg: string, ok?: boolean) => void,
  after: () => void,
) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useWindow<Form>()
  const load = useCallback(async () => {
    const { data, error } = await read(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(data))
  }, [db, read])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function change(run: () => PromiseLike<{ error: unknown }>, done: string) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (error) return false
    void load()
    after()
    return true
  }
  return { db, home, why, load, busy, form, change }
}
