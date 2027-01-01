import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/zones'
import type { Making, OrderForm, OutsideForm } from '../lib/making'
import type { Zones } from './useZones'

/** The tab PRODUCTION: what is read, and every change that can be made. A change also refreshes the lots of the page. */
export function useMaking({ change }: Pick<Zones, 'change'>) {
  const db = useMemo(() => createClient(), [])
  const [making, setMaking] = useState<Making | null>(null)
  const [why, setWhy] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const order = useWindow<OrderForm>()
  const outside = useWindow<OutsideForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.zoneMaking(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setMaking(recordOf<Making>(answer))
  }, [db])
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
    saveOrder: (f: OrderForm) => order.save(() => run(() => data.saveOrder(db, f))),
    saveOutside: (f: OutsideForm) => outside.save(() => run(() => data.saveMove(db, f))),
    saveMove: (p: Json) => run(() => data.saveMove(db, p)),
    step: (p: Json) => run(() => data.orderStep(db, p)),
    deliver: (p: Json) => run(() => data.deliverPart(db, p)),
    undo: (id: number, reason: string) => run(() => data.undoMove(db, id, reason)),
  }
}
export type MakingTab = ReturnType<typeof useMaking>
