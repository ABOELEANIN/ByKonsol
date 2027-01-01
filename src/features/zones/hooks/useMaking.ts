import { useCallback, useEffect, useState } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import type { Making, OrderForm, OutsideForm } from '../lib/making'
import type { Zones } from './useZones'

/** The tab PRODUCTION: what is read, and every change that can be made. A change also refreshes the lots of the page. */
export function useMaking({ change, data, zone }: Pick<Zones, 'change' | 'data' | 'zone'>) {
  const [making, setMaking] = useState<Making | null>(null)
  const [why, setWhy] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const order = useWindow<OrderForm>()
  const outside = useWindow<OutsideForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.making()
    setWhy(error ? errMsg(error) : '')
    if (!error) setMaking(recordOf<Making>(answer))
  }, [data])
  useEffect(() => void load(), [load])

  async function run(what: () => PromiseLike<{ error: unknown }>) {
    const ok = await change(what)
    if (ok) await load()
    return ok
  }
  return {
    ...{ making, why, load, order, outside },
    /** The order whose window is open, as it is now */
    shown: making?.orders.find(o => o.id === open),
    show: setOpen,
    saveOrder: (f: OrderForm) => order.save(() => run(() => data.saveOrder({ ...f, regime: zone }))),
    saveOutside: (f: OutsideForm) => outside.save(() => run(() => data.saveMove({ ...f, regime: zone }))),
    saveMove: (p: Json) => run(() => data.saveMove(p)),
    step: (p: Json) => run(() => data.orderStep(p)),
    deliver: (p: Json) => run(() => data.deliverPart(p)),
    undo: (id: number, reason: string) => run(() => data.undoMove(id, reason)),
  }
}
export type MakingTab = ReturnType<typeof useMaking>
