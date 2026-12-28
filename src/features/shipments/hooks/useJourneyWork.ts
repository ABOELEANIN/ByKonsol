import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { shipmentJourney } from '../data/pages'
import type { Journey } from '../lib/journey'

/** THE JOURNEY of one shipment of the list: undefined while it is read */
export function useJourneyWork(id: string) {
  const [journey, setJourney] = useState<Journey | null>()
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const load = useCallback(async () => {
    const mine = latest()
    const answer = await shipmentJourney(createClient(), id)
    if (!mine()) return
    setWhy(unread(answer))
    if (!answer.error) setJourney(recordOf<Journey>(answer.data))
  }, [id, latest])
  useEffect(() => {
    void load()
  }, [load])
  return { journey, why, load }
}
