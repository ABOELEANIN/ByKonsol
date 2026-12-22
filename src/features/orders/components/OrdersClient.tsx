'use client'
import { type OrderKind } from '../lib/ordersExcel'
import { Opt } from '../lib/ordersShared'
import { useOrders } from './useOrders'
import OrdersTop from './OrdersTop'
import OrdersTable from './OrdersTable'
import OrderEditor from './OrderEditor'
import OrderUpload from './OrderUpload'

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
  const {} = m
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <OrdersTop m={m} />
      <OrdersTable m={m} />
      <OrderEditor m={m} />
      <OrderUpload m={m} />
    </div>
  )
}
