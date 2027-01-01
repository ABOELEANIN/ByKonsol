'use client'
import dynamic from 'next/dynamic'
import type { Work } from '../lib/provider'

/** WorkCard, loaded after the rest of the page: the page of a shipment is heavy already */
const Later = dynamic(() => import('./WorkCard'))
export const WorkCard = ({ shipmentId, work }: { shipmentId: string; work: Work | null }) =>
  work && (work.may || work.jobs.length > 0 || !!work.tariffs?.length) ? (
    <Later shipmentId={shipmentId} work={work} />
  ) : null
