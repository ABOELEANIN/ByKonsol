import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/landed'
import type { Bill, BillForm, StepForm } from '../lib/bills'

/** The bills of service providers. `after` reads again what a bill changes: the costs of its consignment. */
export function useBills(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const db = useMemo(() => createClient(), [])
  const [list, setList] = useState<Bill[] | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const bill = useWindow<BillForm>()
  const step = useWindow<StepForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.bills(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setList(rowsOf<Bill>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  async function change(run: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (error) return false
    void load()
    after()
    return true
  }
  return {
    ...{ list, why, load, busy, bill, step },
    saveBill: ({ contract: _c, currency: _u, tax_pct: _t, ...f }: BillForm) =>
      bill.save(() => change(() => data.saveBill(db, f))),
    takeStep: ({ id, action, note, reference, agreed }: StepForm) =>
      step.save(() => change(() => data.billStep(db, id, action, { note, reference, agreed }))),
  }
}
export type Bills = ReturnType<typeof useBills>
