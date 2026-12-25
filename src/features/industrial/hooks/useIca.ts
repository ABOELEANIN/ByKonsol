import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/ica'
import type { BomUse, Dispute, DisputeForm, Figures, FiguresForm, Kind } from '../lib/ica'
import type { Lot, Scrap, Treatment, TreatmentForm, UseForm } from '../lib/ica'
import type { Order, OrderForm, ScrapForm } from '../lib/making'

export type Tab = 'FIGURES' | 'COMPARE' | 'MAKING' | 'MASS' | 'DISPUTES' | 'KINDS' | 'USES'
export type Home = {
  organization: string
  on: boolean
  kinds: Kind[]
  treatments: Treatment[]
  norms: Figures[]
  uses: BomUse[]
  orders: Order[]
  scrap: Scrap[]
  disputes: Dispute[]
  sites: { code: string; name: string | null }[]
  lots: Lot[]
}

/** The page INDUSTRIAL CONTROL AUTHORITY: what is read, and every change that can be made */
export function useIca(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('FIGURES')
  const [busy, setBusy] = useState(false)
  const [figures, showFigures] = useState<string | null>(null)
  const [order, showOrder] = useState<string | null>(null)
  const edit = useWindow<FiguresForm>()
  const newOrder = useWindow<OrderForm>()
  const scrap = useWindow<ScrapForm>()
  const dispute = useWindow<DisputeForm>()
  const treatment = useWindow<TreatmentForm>()
  const use = useWindow<UseForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.icaHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function change(run: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash(done)
    await load()
    return true
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change })
  return {
    ...{ db, home, why, load, tab, setTab, busy, edit, newOrder, scrap, dispute, treatment, use },
    /** The figures and the order whose window is open, as they are now */
    figures: home?.norms.find(n => n.id === figures),
    order: home?.orders.find(o => o.id === order),
    ...{ showFigures, showOrder },
    papersOf: (f: Figures) => papers('NORM', f.id),
    saveFigures: (f: FiguresForm) => edit.save(() => change(() => data.saveFigures(db, f))),
    figuresStep: (id: string, action: string, note = '') => change(() => data.figuresStep(db, { id, action, note })),
    saveOrder: (f: OrderForm) => newOrder.save(() => change(() => data.saveOrder(db, f))),
    orderStep: (p: Json) => change(() => data.orderStep(db, p)),
    saveMove: (p: Json) => change(() => data.saveMove(db, p)),
    undoMove: (id: number, reason: string) => change(() => data.undoMove(db, id, reason)),
    saveScrap: (f: ScrapForm) => scrap.save(() => change(() => data.saveMove(db, { kind: 'SCRAP_OUT', ...f }))),
    saveDispute: (f: DisputeForm) => dispute.save(() => change(() => data.saveDispute(db, f))),
    saveTreatment: (f: TreatmentForm) => treatment.save(() => change(() => data.saveTreatment(db, f))),
    saveUse: (f: UseForm) => use.save(() => change(() => data.saveUse(db, f))),
  }
}
export type Ica = ReturnType<typeof useIca>
