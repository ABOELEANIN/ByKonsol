// The approved orders a shipment starts from: purchase orders inbound, sales orders outbound (docs/adr/0019).
export type OrderKind = 'PO' | 'SO'
export interface OrderChoice {
  id: string
  order_no: string
  order_date: string
  party: string | null
  party_name: string | null
  incoterm: string | null
  approved_on: string
  approved_by: string | null
  approval_ref: string | null
}
export interface OrderChoices {
  kind: OrderKind | null
  orders: OrderChoice[]
}
export interface ShipmentOrder {
  id: string
  order_no: string
  approved_on: string | null
  approved_by: string | null
  approval_ref: string | null
  cancelled: boolean
}
export interface ShipmentOrders {
  kind: OrderKind | null
  orders: ShipmentOrder[]
}

export const KIND_PAGE: Record<OrderKind, string> = { PO: '/orders/purchase', SO: '/orders/sales' }

export const choiceLabel = (o: OrderChoice) => [o.order_no, o.party_name, o.order_date].filter(Boolean).join(' · ')
/** Who approved it where it comes from, as one line */
export const approvalLine = (o: Pick<ShipmentOrder, 'approved_on' | 'approved_by' | 'approval_ref'>) =>
  [o.approved_on, o.approved_by, o.approval_ref].filter(Boolean).join(' · ')
