import dynamic from 'next/dynamic'
import { useState } from 'react'
import { Tabs } from '@/shared/ui/register'
import type { OrderKind } from '../../lib/ordersExcel'

const Lines = dynamic(() => import('./Lines').then(m => m.Lines), { loading: () => null })
const Differences = dynamic(() => import('./Differences').then(m => m.Differences), { loading: () => null })
const ClassRules = dynamic(() => import('./ClassRules').then(m => m.ClassRules), { loading: () => null })
const Connections = dynamic(() => import('./Connections').then(m => m.Connections), { loading: () => null })

type OrderTab = 'orders' | 'lines' | 'differences' | 'classes' | 'connections'
/** The tabs of PURCHASE ORDERS and SALES ORDERS. Rules for machinery are about purchases only */
const tabsOf = (kind: OrderKind, isManager: boolean): [OrderTab, string][] => [
  ['orders', 'ORDERS'],
  ['lines', kind === 'PO' ? 'MATERIAL TO BRING IN' : 'FINISHED GOODS TO SEND'],
  ['differences', 'DIFFERENCES'],
  ...(isManager && kind === 'PO' ? [['classes', 'MACHINERY, TOOLS AND SAMPLES'] as [OrderTab, string]] : []),
  ...(isManager ? [['connections', 'CONNECTED SYSTEMS'] as [OrderTab, string]] : []),
]

type Props = { kind: OrderKind; isManager: boolean; wanted: string; flash: (msg: string, ok?: boolean) => void }
/** Which tab is open, its row of tabs, and what is in it when it is not the list of orders */
export function useOrderTabs({ kind, isManager, wanted, flash }: Props) {
  const tabs = tabsOf(kind, isManager)
  const [at, setAt] = useState<OrderTab>(tabs.find(([key]) => key === wanted)?.[0] ?? 'orders')
  const go = (tab: OrderTab) => {
    setAt(tab)
    window.history.replaceState(null, '', tab === 'orders' ? window.location.pathname : `?tab=${tab}`)
  }
  const row = <Tabs tabs={tabs} at={at} go={go} />
  const body = {
    orders: null,
    lines: <Lines kind={kind} />,
    differences: <Differences />,
    classes: <ClassRules flash={flash} />,
    connections: <Connections flash={flash} />,
  }[at]
  return { row, body }
}
