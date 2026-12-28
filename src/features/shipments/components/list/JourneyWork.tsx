'use client'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useJourneyWork } from '../../hooks/useJourneyWork'
import { OpenCards } from '../detail/EditCard'
import JourneyCard from '../detail/JourneyCard'

/** A shipment that was opened in the list: its card THE JOURNEY, open */
export default function JourneyWork({ id }: { id: string }) {
  const { journey, why, load } = useJourneyWork(id)
  if (journey === undefined || why) return <Waiting why={why} again={load} />
  return (
    <OpenCards.Provider value>
      <JourneyCard shipmentId={id} journey={journey} />
    </OpenCards.Provider>
  )
}
