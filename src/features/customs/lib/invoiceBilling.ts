// Who the orders of a shipment say sends or gets its commercial invoice (public.fn_shipment_billing, docs/adr/0122). No React.
import type { Inv } from './customs'

export type Billing = {
  direction: 'PURCHASE' | 'SALE'
  parties: { org_uid: string; name: string; country: string | null; other: boolean; orders: string[] }[]
}

/** The other side of an invoice: the buyer of a sale, the seller of a purchase */
export const invOther = (d: Inv) => (d.direction === 'SALE' ? d.buyer_org_uid : d.seller_org_uid) ?? null
export const withOther = (d: Inv, uid: string | null, name?: string | null): Inv => ({
  ...d,
  seller_org_uid: d.direction === 'SALE' ? null : uid,
  buyer_org_uid: d.direction === 'SALE' ? uid : null,
  other_name: name,
})

/** A new invoice takes the organization of the orders; what a person chose stays, and of several a person chooses */
export function proposed(d: Inv, shipment: string, { direction, parties }: Billing): Inv {
  if (d.id || d.shipment_id !== shipment || invOther(d)) return d
  const now = withOther({ ...d, direction }, null, d.other_name)
  return parties.length === 1 ? withOther(now, parties[0].org_uid, parties[0].name) : now
}
