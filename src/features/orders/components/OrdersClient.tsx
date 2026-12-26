'use client'
import dynamic from 'next/dynamic'
import { type OrderKind } from '../lib/ordersExcel'
import { Opt } from '../lib/ordersShared'
import { useOrders } from './useOrders'
import OrdersTop from './OrdersTop'
import OrdersTable from './OrdersTable'
import OrderEditor from './OrderEditor'

// windows that a person opens now and then are loaded when they open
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
}) {
  const m = useOrders({ kind, canEdit, isManager, isPlatform, myCompany, companyName, companies, incoterms, uoms })
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {m.node}
      <OrdersTop m={m} />
      <OrdersTable m={m} />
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
