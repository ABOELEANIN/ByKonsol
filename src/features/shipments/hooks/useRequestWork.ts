import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { shipmentLoad } from '../data/load'
import { shipmentPlan, shipmentServices, shipmentTender } from '../data/pages'
import type { Missing, ShipmentLoad } from '../lib/load'
import type { ShipmentPlan } from '../lib/plan'
import type { ShipmentServices } from '../lib/services'
import type { ShipmentTender } from '../lib/tender'

type Work =
  | { card: 'MOVEMENT'; plan: ShipmentPlan | null }
  | { card: 'SERVICE'; services: ShipmentServices | null }
  | { card: 'TENDER'; tender: ShipmentTender | null }
  | { card: 'LOAD'; load: ShipmentLoad | null }

/** What a shipping request still needs is one card of its page: only that one is read */
export function useRequestWork(id: string, missing: Missing) {
  const [work, setWork] = useState<Work | null>(null)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const mine = latest()
    const db = createClient()
    const card = missing === 'MOVEMENT' || missing === 'SERVICE' || missing === 'TENDER' ? missing : 'LOAD'
    const ask = { MOVEMENT: shipmentPlan, SERVICE: shipmentServices, TENDER: shipmentTender, LOAD: shipmentLoad }[card]
    const answer = await ask(db, id)
    if (!mine()) return
    setWhy(unread(answer))
    if (answer.error) return
    if (card === 'MOVEMENT') setWork({ card, plan: recordOf(answer.data) })
    else if (card === 'SERVICE') setWork({ card, services: recordOf(answer.data) })
    else if (card === 'TENDER') setWork({ card, tender: recordOf(answer.data) })
    else setWork({ card, load: recordOf(answer.data) })
  }, [id, missing, latest])
  useEffect(() => {
    void load()
  }, [load])
  return { work, why, load }
}
