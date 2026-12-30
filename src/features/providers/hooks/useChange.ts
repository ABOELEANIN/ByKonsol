import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'

type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>

/** A record on the screen that every change gives back as it is now. `change` says whether it worked. */
export function useChange<T>(first: T, flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [now, setNow] = useState(first)
  const [busy, setBusy] = useState(false)
  /** Runs one change and tells how it ended; `keep` false when the answer is not the record */
  async function change(run: (db: Db) => Answer, done: string, keep = true): Promise<{ ok: boolean; data: unknown }> {
    setBusy(true)
    const { data, error } = await run(db)
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else {
      if (keep) setNow(data as T)
      flash(done)
    }
    return { ok: !error, data }
  }
  return { now, setNow, busy, change, db }
}
export type Change = ReturnType<typeof useChange>['change']
