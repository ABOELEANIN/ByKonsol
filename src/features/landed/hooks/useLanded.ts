import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/landed'
import {
  chargePayload,
  type Boxes,
  type BoxForm,
  type ChargeForm,
  type CostFile,
  type Home,
  type KindForm,
} from '../lib/landed'

export type Tab = 'COSTS' | 'CONTAINERS' | 'KINDS'
type Flash = (msg: string, ok?: boolean) => void

/** One record that is chosen in a list. An answer to an earlier choice is dropped. */
function useChosen<T extends object>(read: (key: string) => PromiseLike<{ data: unknown; error: unknown }>) {
  const [key, setKey] = useState('')
  const [record, setRecord] = useState<T | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(
    async (to: string) => {
      const mine = latest()
      setWhy('')
      if (!to) return
      const { data: answer, error } = await read(to)
      if (!mine()) return
      const found = recordOf<T>(answer)
      setWhy(error ? errMsg(error) : found ? '' : 'Something went wrong. Please try again.')
      if (!error) setRecord(found)
    },
    [read, latest],
  )
  const choose = (to: string) => {
    setKey(to)
    setRecord(null)
    void load(to)
  }
  return { key, record, why, choose, again: () => load(key) }
}

/** The page LANDED COST: what is read, and every change that can be made */
export function useLanded(flash: Flash) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('COSTS')
  const [busy, setBusy] = useState(false)
  const file = useChosen<CostFile>(useCallback((ref: string) => data.costFile(db, ref), [db]))
  const boxes = useChosen<Boxes>(useCallback((id: string) => data.containers(db, id), [db]))
  const kind = useWindow<KindForm>()
  const charge = useWindow<ChargeForm>()
  const box = useWindow<BoxForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.landedHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  async function change(run: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash('Saved')
    void load()
    void file.again()
    void boxes.again()
    return true
  }
  return {
    ...{ home, why, load, tab, setTab, busy, file, boxes, kind, charge, box },
    saveKind: (f: KindForm) => kind.save(() => change(() => data.saveKind(db, f))),
    saveCharge: (f: ChargeForm) => charge.save(() => change(() => data.saveCharge(db, chargePayload(file.key, f)))),
    saveBox: (f: BoxForm) => box.save(() => change(() => data.saveContainer(db, { ...f, shipment: boxes.key }))),
    takeBack: (id: number, reason: string) => change(() => data.reverseCharge(db, id, reason)),
    divideAgain: () => change(() => data.divideAgain(db, file.key)),
  }
}
export type Landed = ReturnType<typeof useLanded>
