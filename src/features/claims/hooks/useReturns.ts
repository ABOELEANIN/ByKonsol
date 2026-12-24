import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { returnsHome, saveReturn, undoReturn } from '../data/claims'
import { returnToSave, type ReturnForm, type ReturnsHome } from '../lib/returns'

/** The tab EXPORTED AGAIN: read when it is opened. `after` = what else has to be read again after a change. */
export function useReturns(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<ReturnsHome | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useWindow<ReturnForm>()
  const load = useCallback(async () => {
    const { data, error } = await returnsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<ReturnsHome>(data))
  }, [db])
  useEffect(() => void load(), [load])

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
  return {
    ...{ home, why, load, busy, form },
    save: (f: ReturnForm, h: ReturnsHome) => form.save(() => change(() => saveReturn(db, returnToSave(f, h)), 'Saved')),
    undo: (id: number, note: string) => change(() => undoReturn(db, id, note), 'Taken back'),
  }
}
export type Returns = ReturnType<typeof useReturns>
