import Link from '@/shared/lib/nav'
import { incotermLabel } from '@/shared/lib/incoterms'
import { AskedGoods, type Asked } from '../portal/AskedGoods'
import SharedShipmentCard, { type Shared } from '../SharedShipmentCard'
import { Booked, type Booking } from '../portal/RequestList'
import { font, titleOf } from './look'

/** The shipment of another organization that mine has a part in: only the shared view. */
type Props = { id: string; shared: Shared; isManager: boolean; asked: Asked[]; booking?: Booking }
export function SharedOnly({ id, shared, isManager, asked, booking }: Props) {
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <div
        style={{
          marginBottom: 6,
          fontFamily: font,
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        SHARED BY {shared.owner_name.toUpperCase()}
      </div>
      <div
        style={{
          fontFamily: font,
          fontWeight: 900,
          fontSize: 18,
          color: 'var(--byk-text)',
          letterSpacing: '0.03em',
          marginBottom: 4,
        }}
      >
        {titleOf(shared.reference, id)}
      </div>
      <div style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-sub)', marginBottom: 18 }}>
        {[
          shared.port_of_loading && `From ${shared.port_of_loading}`,
          shared.port_of_discharge && `to ${shared.port_of_discharge}`,
          incotermLabel(shared.incoterm),
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {booking && (
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, fontFamily: font, fontSize: 13 }}
        >
          <Link href={`/portal/bookings/${id}`} style={{ color: '#129AF1', textDecoration: 'none' }}>
            THE JOURNEY
          </Link>
          <Booked b={booking} />
        </div>
      )}
      <AskedGoods goods={asked} />
      <SharedShipmentCard shipmentId={id} initial={shared} isLogisticsManager={isManager} />
    </div>
  )
}
