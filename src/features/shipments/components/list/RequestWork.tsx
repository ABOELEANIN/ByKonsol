'use client'
import type { ReactNode } from 'react'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useRequestWork } from '../../hooks/useRequestWork'
import type { BoardRow } from '../../lib/board'
import { tenderKey } from '../../lib/tender'
import { OpenCards } from '../detail/EditCard'
import PlanCard from '../detail/PlanCard'
import ServiceCard from '../detail/ServiceCard'
import TenderCard from '../detail/TenderCard'
import LoadCard from '../load/LoadCard'

const Part = ({ open, children }: { open: boolean; children: ReactNode }) => (
  <OpenCards.Provider value={open}>{children}</OpenCards.Provider>
)

/**
 * A shipping request that was opened in the list: its parts of THE PLAN up to the one that it needs next, which stands
 * open. The parts before it can be opened and changed here too: the Logistics team has no other page for them.
 */
export default function RequestWork({ r }: { r: BoardRow }) {
  const { work, why, load } = useRequestWork(r)
  if (!work || why) return <Waiting why={why} again={load} />
  const { next, plan, services, tender } = work
  return (
    <>
      <Part open={next === 'MOVEMENT'}>
        <PlanCard shipmentId={r.id} plan={plan} />
      </Part>
      {services && (
        <Part open={next === 'SERVICE'}>
          <ServiceCard key={`${services.mot} ${services.planned}`} shipmentId={r.id} services={services} />
        </Part>
      )}
      {tender && (tender.ready || next === 'TENDER') && (
        <Part open={next === 'TENDER'}>
          <TenderCard key={tenderKey(tender)} shipmentId={r.id} tender={tender} />
        </Part>
      )}
      {next === 'LOAD' && (
        <Part open>
          <LoadCard id={r.id} load={work.load} way={{ mot: r.mot, truck: plan?.truck ?? null }} />
        </Part>
      )}
    </>
  )
}
