'use client'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useRequestWork } from '../../hooks/useRequestWork'
import type { Missing } from '../../lib/load'
import { tenderKey } from '../../lib/tender'
import { OpenCards } from '../detail/EditCard'
import PlanCard from '../detail/PlanCard'
import ServiceCard from '../detail/ServiceCard'
import TenderCard from '../detail/TenderCard'
import LoadCard from '../load/LoadCard'

/** A shipping request that was opened in the list: the one card that it needs next, open */
export default function RequestWork({ id, missing }: { id: string; missing: Missing }) {
  const { work, why, load } = useRequestWork(id, missing)
  if (!work || why) return <Waiting why={why} again={load} />
  return (
    <OpenCards.Provider value>
      {work.card === 'MOVEMENT' && <PlanCard shipmentId={id} plan={work.plan} />}
      {work.card === 'SERVICE' && work.services && <ServiceCard shipmentId={id} services={work.services} />}
      {work.card === 'TENDER' && work.tender && (
        <TenderCard key={tenderKey(work.tender)} shipmentId={id} tender={work.tender} />
      )}
      {work.card === 'LOAD' && <LoadCard id={id} load={work.load} />}
    </OpenCards.Provider>
  )
}
