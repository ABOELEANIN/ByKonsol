import { useCallback, useEffect, useState } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import {
  entryToSave,
  type ApprovalForm,
  type EntryForm,
  type FeeForm,
  type OutForm,
  type Register,
} from '../lib/register'
import type { Zones } from './useZones'

/** Entry permits, goods outside, approvals and fees: what is read, and every change that can be made */
export function useRegister({ change, data }: Pick<Zones, 'change' | 'data'>) {
  const [register, setRegister] = useState<Register | null>(null)
  const [why, setWhy] = useState('')
  const entry = useWindow<EntryForm>()
  const approval = useWindow<ApprovalForm>()
  const out = useWindow<OutForm>()
  const fee = useWindow<FeeForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.register()
    setWhy(error ? errMsg(error) : '')
    if (!error) setRegister(recordOf<Register>(answer))
  }, [data])
  useEffect(() => void load(), [load])

  async function run(what: () => PromiseLike<{ error: unknown }>) {
    const ok = await change(what)
    if (ok) await load()
    return ok
  }
  return {
    ...{ register, why, load, entry, approval, out, fee },
    saveEntry: (f: EntryForm) => entry.save(() => run(() => data.saveEntry(entryToSave(f)))),
    endEntry: (id: string, note: string) => run(() => data.saveEntry({ id, action: 'END', note })),
    saveApproval: (f: ApprovalForm) => approval.save(() => run(() => data.saveApproval(f))),
    undoApproval: (id: string, note: string) => run(() => data.saveApproval({ id, note })),
    letOut: (f: OutForm) => out.save(() => run(() => data.saveOutside(f))),
    outside: (p: Json) => run(() => data.saveOutside(p)),
    saveFee: (f: FeeForm) => fee.save(() => run(() => data.saveFee(f))),
  }
}
export type RegisterTab = ReturnType<typeof useRegister>
