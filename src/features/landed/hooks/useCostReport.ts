import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import * as data from '../data/landed'
import type { CostReport } from '../lib/report'

/** What was received between two days; a change of the days takes the old answer away */
export function useCostReport(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const today = todayIso()
  const [days, setDays] = useState({ from: `${today.slice(0, 4)}-01-01`, to: today })
  const [report, setReport] = useState<CostReport | null>(null)
  const [busy, setBusy] = useState(false)
  const latest = useLatest()

  async function show() {
    const mine = latest()
    setBusy(true)
    const { data: answer, error } = await data.costReport(db, days.from, days.to)
    setBusy(false)
    if (!mine()) return
    if (error) flash(errMsg(error), false)
    else setReport(recordOf<CostReport>(answer))
  }
  return {
    ...{ days, report, busy, show },
    set: (part: Partial<typeof days>) => {
      latest()
      setReport(null)
      setDays({ ...days, ...part })
    },
  }
}
