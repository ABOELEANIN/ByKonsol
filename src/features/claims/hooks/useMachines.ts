import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/claims'
import type { ChargeForm, MachineForm, MachinesHome } from '../lib/machines'

/** The tab MACHINERY: read when it is opened */
export function useMachines(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<MachinesHome | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const machine = useWindow<MachineForm>()
  const charge = useWindow<ChargeForm>()
  const longer = useWindow<Values>()
  const move = useWindow<Values>()
  const load = useCallback(async () => {
    const { data: answer, error } = await data.machinesHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<MachinesHome>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  async function change(run: () => PromiseLike<{ error: unknown }>, done: string) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) void load()
    return !error
  }
  return {
    ...{ home, why, load, busy, machine, charge, longer, move },
    save: (f: MachineForm) => machine.save(() => change(() => data.saveMachine(db, f), 'Saved')),
    remove: (id: string, note: string) => change(() => data.removeMachine(db, id, note), 'Taken out'),
    pay: ({ machine: m, ...rest }: ChargeForm) =>
      charge.save(() => change(() => data.saveCharge(db, { ...rest, machine_id: m.id }), 'Saved')),
    saveLonger: (p: Values) => longer.save(() => change(() => data.saveLongerStay(db, p), 'Saved')),
    saveMove: (p: Values) => move.save(() => change(() => data.saveMachineMove(db, p), 'Saved')),
    undoLonger: (id: number, note: string) => change(() => data.undoLongerStay(db, id, note), 'Taken back'),
    undoPayment: (id: number, note: string) => change(() => data.undoCharge(db, id, note), 'Taken back'),
  }
}
export type Machines = ReturnType<typeof useMachines>
