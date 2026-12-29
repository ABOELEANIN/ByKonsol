import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { shipmentLoad } from '../data/load'
import { shipmentPlan, shipmentServices, shipmentTender } from '../data/pages'
import type { BoardRow } from '../lib/board'
import type { ShipmentLoad } from '../lib/load'
import type { ShipmentPlan } from '../lib/plan'
import type { ShipmentServices } from '../lib/services'
import type { ShipmentTender } from '../lib/tender'

const PARTS = ['MOVEMENT', 'SERVICE', 'TENDER', 'LOAD'] as const
type Part = (typeof PARTS)[number]
type Work = {
  /** The part that the request needs next */
  next: Part
  plan: ShipmentPlan | null
  services: ShipmentServices | null
  tender: ShipmentTender | null
  load: ShipmentLoad | null
}
const nextOf = (missing: BoardRow['missing']): Part => PARTS.find(p => p === missing) ?? 'LOAD'

/** The parts of a shipping request up to the one that it needs next; those after it are not read. They are read again with
 *  each new row of the list, so what was saved in one part is known to the others. */
export function useRequestWork(row: BoardRow) {
  const [work, setWork] = useState<Work | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const mine = latest()
    const db = createClient()
    const next = nextOf(row.missing)
    const upTo = PARTS.slice(0, PARTS.indexOf(next) + 1)
    const ask = { MOVEMENT: shipmentPlan, SERVICE: shipmentServices, TENDER: shipmentTender, LOAD: shipmentLoad }
    const answers = await Promise.all(upTo.map(p => ask[p](db, row.id)))
    if (!mine()) return
    const failed = answers.find(a => a.error)
    setWhy(failed ? unread(failed) : '')
    if (failed) return
    const [plan, services, tender, loaded] = answers.map(a => a.data)
    setWork({
      ...{ next, plan: recordOf<ShipmentPlan>(plan), services: recordOf<ShipmentServices>(services) },
      ...{ tender: recordOf<ShipmentTender>(tender), load: recordOf<ShipmentLoad>(loaded) },
    })
  }, [row, latest])
  useEffect(() => {
    void load()
  }, [load])
  return { work, why, load }
}
