import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { confirmLine, madeForLine, orderProgress, shipLine } from '../data/quantities'
import type { ConfirmForm, MadeForForm, Progress, SalesProgress, ShipForm } from '../lib/quantities'

/** The quantities of one order, and what can be written down about them */
export function useQuantities(db: Db, order: string, flash: (msg: string, ok?: boolean) => void) {
  const [progress, setProgress] = useState<Progress | SalesProgress | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const confirm = useWindow<ConfirmForm>()
  const ship = useWindow<ShipForm>()
  const madeFor = useWindow<MadeForForm>()
  const latest = useLatest()

  const load = useCallback(async () => {
    const mine = latest()
    const { data, error } = await orderProgress(db, order)
    if (!mine()) return
    setWhy(error ? errMsg(error) : '')
    if (!error) setProgress(recordOf<Progress | SalesProgress>(data))
  }, [db, order, latest])
  useEffect(() => void load(), [load])

  async function change(run: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (!error) void load()
    return !error
  }
  return {
    ...{ progress, why, load, busy, confirm, ship, madeFor },
    saveConfirm: ({ name: _n, ...f }: ConfirmForm) => confirm.save(() => change(() => confirmLine(db, f))),
    withdraw: (id: string, note: string) => change(() => confirmLine(db, { withdraw: id, note })),
    saveShip: (f: ShipForm) => {
      if (!f.shipment || f.qty === '') return flash('Choose a shipment and enter a quantity', false)
      return ship.save(() => change(() => shipLine(db, f.line_id, f.shipment, Number(f.qty))))
    },
    saveMadeFor: (f: MadeForForm) => {
      if (f.rows.some(r => !r.so_line_id || !(Number(r.qty) > 0)))
        return flash('Choose a sales order line and enter a quantity', false)
      const rows = f.rows.map(({ so_line_id, qty }) => ({ so_line_id, qty }))
      return madeFor.save(() => change(() => madeForLine(db, f.line_id, rows)))
    },
  }
}
export type Quantities = ReturnType<typeof useQuantities>
