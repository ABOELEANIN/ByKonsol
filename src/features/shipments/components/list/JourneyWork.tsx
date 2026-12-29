'use client'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useJourneyWork } from '../../hooks/useJourneyWork'
import JourneyCard from '../detail/JourneyCard'

/** A shipment that was opened in the list: its card THE JOURNEY */
export default function JourneyWork({ id }: { id: string }) {
  const { journey, why, load } = useJourneyWork(id)
  if (journey === undefined || why) return <Waiting why={why} again={load} />
  return <JourneyCard shipmentId={id} journey={journey} />
}
