'use client'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import type { Start } from '../hooks/useStartGoods'
import type { StartChoices } from '../lib/goods'
import NewShipmentForm from './NewShipmentForm'
import { StatusTabs } from './list/StatusTabs'

const ReturnRequest = dynamic(() => import('./returns/ReturnRequest').then(m => m.ReturnRequest))

type Props = { choices: StartChoices | null; start: Start; returns?: string }
/** A shipping request for goods of an order, or for goods that come back */
export function NewRequest({ choices, start, returns }: Props) {
  const [kind, setKind] = useState<'ORDER' | 'RETURN'>(returns ? 'RETURN' : 'ORDER')
  return (
    <>
      <StatusTabs
        tabs={[
          { key: 'ORDER', label: 'GOODS OF AN ORDER', late: 0 },
          { key: 'RETURN', label: 'RETURN OF GOODS', late: 0 },
        ]}
        at={kind}
        go={to => setKind(to === 'RETURN' ? 'RETURN' : 'ORDER')}
      />
      {kind === 'ORDER' ? <NewShipmentForm choices={choices} start={start} /> : <ReturnRequest first={returns} />}
    </>
  )
}
