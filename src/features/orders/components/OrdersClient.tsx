'use client'
import dynamic from 'next/dynamic'
import { type OrderKind } from '../lib/ordersExcel'
import { Opt } from '../lib/ordersShared'
import { useOrders } from './useOrders'
import OrdersTop from './OrdersTop'
import OrdersTable from './OrdersTable'
import { useOrderTabs } from './approved/OrderTabs'

// windows that a person opens now and then are loaded when they open; the editor right after the page itself
const OrderEditor = dynamic(() => import('./OrderEditor'), { loading: () => null })
const OrderUpload = dynamic(() => import('./OrderUpload'), { loading: () => null })
const OrderQuantities = dynamic(() => import('./OrderQuantities').then(m => m.OrderQuantities), { loading: () => null })

export default function OrdersClient({
  kind,
  canEdit,
  isManager,
  isPlatform,
  myCompany,
  companyName,
  companies,
  incoterms,
  uoms,
  tab,
}: {
  kind: OrderKind
  canEdit: boolean
  isManager: boolean
  isPlatform: boolean
  myCompany: string
  companyName: string
  companies: { id: string; name: string; tax_id: string }[]
  incoterms: Opt[]
  uoms: Opt[]
  tab: string
}) {
  const m = useOrders({ kind, canEdit, isManager, isPlatform, myCompany, companyName, companies, incoterms, uoms })
  const { row, body } = useOrderTabs({ kind, isManager, wanted: tab, flash: m.flash })
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {m.node}
      <OrdersTop m={m} tabs={row} list={!body} />
      {body ?? <OrdersTable m={m} />}
      <OrderEditor m={m} />
      {(m.preview || m.mapper) && <OrderUpload m={m} />}
      {m.quantitiesOf && (
        <OrderQuantities
          key={m.quantitiesOf}
          db={m.supabase}
          order={m.quantitiesOf}
          flash={m.flash}
          close={() => m.setQuantitiesOf('')}
        />
      )}
    </div>
  )
}
