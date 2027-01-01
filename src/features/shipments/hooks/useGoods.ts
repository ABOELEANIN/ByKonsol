import { useRouter } from '@/shared/lib/nav'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { putGoods, saveStep } from '../data/goods'
import type { Picked, StepForm } from '../lib/goods'

type BackForm = { id: number; note: string }
type QtyForm = { line_id: string; name: string; qty: string }

/** What can be changed about the goods of a shipment; the page reads them again after each change */
export function useGoods(shipment: string) {
  const router = useRouter()
  const db = useMemo(() => createClient(), [])
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const [step, back, amount, more] = [
    useWindow<StepForm>(),
    useWindow<BackForm>(),
    useWindow<QtyForm>(),
    useWindow<Picked[]>(),
  ]

  async function run(call: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    setWhy(error ? errMsg(error) : '')
    if (!error) router.refresh()
    return !error
  }
  /** One line after the other: what was refused stays in the window */
  async function addAll(lines: Picked[]) {
    for (const [nth, p] of lines.entries()) {
      if (await run(() => putGoods(db, p.line.id, shipment, Number(p.qty)))) continue
      more.change(() => lines.slice(nth))
      return false
    }
    return true
  }
  return {
    ...{ busy, why, step, back, amount, more },
    open: (show: () => void) => (setWhy(''), show()),
    saveStep: ({ name: _n, ...f }: StepForm) => step.save(() => run(() => saveStep(db, f))),
    takeBack: (f: BackForm) => back.save(() => run(() => saveStep(db, { take_back: f.id, note: f.note }))),
    saveAmount: (f: QtyForm) => amount.save(() => run(() => putGoods(db, f.line_id, shipment, Number(f.qty)))),
    addGoods: (lines: Picked[]) => more.save(() => addAll(lines)),
  }
}
export type GoodsModel = ReturnType<typeof useGoods>
