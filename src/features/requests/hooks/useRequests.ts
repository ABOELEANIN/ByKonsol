import { useCallback, useEffect, useMemo, useState } from 'react'
import { listPartners, masterUoms, partyOf, type PartnerRow, type Party } from '@/features/orders/parts'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/requests'
import { sentOrder, sentRequest, type Home, type OrderForm, type RequestForm, type Uom } from '../lib/requests'

/** The page PURCHASE REQUESTS: what is read, and every change that can be made */
export function useRequests(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [uoms, setUoms] = useState<Uom[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [busy, setBusy] = useState(false)
  const [request, order] = [useWindow<RequestForm>(), useWindow<OrderForm>()]

  const load = useCallback(async () => {
    const [asked, units] = await Promise.all([data.requests(db), masterUoms(db)])
    const error = asked.error || units.error
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setHome(recordOf<Home>(asked.data))
    setUoms(
      (units.data ?? [])
        .filter(u => (u.use || '').trim().toLowerCase() !== 'charge')
        .map(u => ({ code: u.code ?? '', name: u.name ?? '' })),
    )
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  /** The list of external organizations is long: it is read when the first order is made */
  async function openOrder(f: OrderForm) {
    if (home && !parties.length) {
      setBusy(true)
      const { data: list, error } = await listPartners(db, home.organization)
      setBusy(false)
      if (error) return flash(errMsg(error), false)
      setParties(
        rowsOf<PartnerRow>(list)
          .map(partyOf)
          .filter(p => p.active && p.approval !== 'rejected'),
      )
    }
    order.open(f)
  }
  return {
    ...{ home, why, load, uoms, parties, busy, request, order, openOrder },
    save: (f: RequestForm) => request.save(() => run(() => data.saveRequest(db, sentRequest(f)))),
    step: (id: string, action: string, note?: string) => run(() => data.requestStep(db, id, action, note)),
    saveOrder: (f: OrderForm) =>
      order.save(() => run(() => data.orderOfRequest(db, sentOrder(f)), 'Purchase order saved')),
  }
}
export type Requests = ReturnType<typeof useRequests>
export type Loaded = Requests & { home: Home }
