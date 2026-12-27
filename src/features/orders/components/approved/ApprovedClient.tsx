'use client'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { Tabs } from '@/shared/ui/register'
import { Lines } from './Lines'

const Differences = dynamic(() => import('./Differences').then(m => m.Differences), { loading: () => null })
const ClassRules = dynamic(() => import('./ClassRules').then(m => m.ClassRules), { loading: () => null })
const Connections = dynamic(() => import('./Connections').then(m => m.Connections), { loading: () => null })

type Tab = 'PO' | 'SO' | 'classes' | 'differences' | 'connections'
const TABS: [Tab, string][] = [
  ['PO', 'MATERIAL TO BRING IN'],
  ['SO', 'FINISHED GOODS TO SEND'],
  ['differences', 'DIFFERENCES'],
]
const MANAGERS: [Tab, string][] = [
  ['classes', 'MACHINERY, TOOLS AND SAMPLES'],
  ['connections', 'CONNECTED SYSTEMS'],
]

/** APPROVED ORDERS: what may go on a shipment, line by line, and why the rest may not */
export function ApprovedClient({ isManager }: { isManager: boolean }) {
  const { flash, node } = useToast()
  const [tab, setTab] = useState<Tab>('PO')
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ORDERS"
        title="APPROVED ORDERS"
        sub="Shipping requests start here: from lines of approved material purchase orders and of approved finished goods sales orders. Orders are made and approved in your ERP."
      />
      <Tabs tabs={isManager ? [...TABS, ...MANAGERS] : TABS} at={tab} go={setTab} />
      {(tab === 'PO' || tab === 'SO') && <Lines key={tab} kind={tab} />}
      {tab === 'differences' && <Differences />}
      {tab === 'classes' && <ClassRules flash={flash} />}
      {tab === 'connections' && <Connections flash={flash} />}
      {node}
    </div>
  )
}
