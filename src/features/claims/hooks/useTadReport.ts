import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/claims'
import type { TadReport } from '../lib/reports'

/** Temporary admission between two days; a change of the days takes the old answer away */
export function useTadReport(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const today = todayIso()
  const [days, setDays] = useState({ from: `${today.slice(0, 4)}-01-01`, to: today })
  const [report, setReport] = useState<TadReport | null>(null)
  const [busy, setBusy] = useState(false)

  async function show() {
    setBusy(true)
    const { data: answer, error } = await data.tadReport(db, days.from, days.to)
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else setReport(recordOf<TadReport>(answer))
  }
  return {
    ...{ days, report, busy, show },
    set: (part: Partial<typeof days>) => {
      setReport(null)
      setDays({ ...days, ...part })
    },
  }
}
