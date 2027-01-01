import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { returnMoney, saveReturnNote } from '../data/returnMoney'
import type { ReturnMoney } from '../lib/returnMoney'

/** The money of one return, and every change of its notes */
export function useReturnMoney(shipment: string) {
  const db = useMemo(() => createClient(), [])
  const [money, setMoney] = useState<ReturnMoney | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const note = useWindow<Values>()
  const settle = useWindow<Values>()

  const load = useCallback(async () => {
    const { data, error } = await returnMoney(db, shipment)
    setWhy(error ? errMsg(error) : '')
    if (!error) setMoney(recordOf<ReturnMoney>(data))
  }, [db, shipment])
  useEffect(() => void load(), [load])

  /** True when it is stored; why it was refused stays in the window */
  async function run(p: Values) {
    setBusy(true)
    const { error } = await saveReturnNote(db, { ...p, shipment })
    setBusy(false)
    setWhy(error ? errMsg(error) : '')
    if (!error) await load()
    return !error
  }
  return {
    ...{ money, why, busy, note, settle },
    open: (show: () => void) => (setWhy(''), show()),
    saveNote: (v: Values) => note.save(() => run(v)),
    saveSettled: (v: Values) => settle.save(() => run(v)),
    remove: (id: string, reason: string) => run({ id, action: 'REMOVE', why: reason }),
  }
}
export type MoneyModel = ReturnType<typeof useReturnMoney>
