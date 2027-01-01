import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Area } from '@/infra/session/work'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/workRoles'
import type { GrantForm, Level, WorkRoles } from '../lib/workRoles'

/** The tab WORK ROLES: who has which role and what each role opens */
export function useWorkRoles(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<WorkRoles | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const grant = useWindow<GrantForm>()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.workRoles(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<WorkRoles>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  async function run(call: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (!error) await load()
    return !error
  }
  return {
    ...{ home, why, load, busy, grant },
    give: (f: GrantForm) => grant.save(() => run(() => data.giveRole(db, f))),
    take: (id: string, note: string) => run(() => data.takeRole(db, id, note)),
    setCustomsOnly: (on: boolean) => run(() => data.saveCustomsOnly(db, on)),
    setRight: (role: string, area: Area, level: Level) => run(() => data.saveRight(db, role, area, level)),
  }
}
export type Roles = ReturnType<typeof useWorkRoles>
