import { incotermLabel } from '@/shared/lib/incoterms'
import { AskedGoods, type Asked } from '../portal/AskedGoods'
import SharedShipmentCard, { type Shared } from '../SharedShipmentCard'
import { font, titleOf } from './look'

/** The shipment of another organization that mine has a part in: only the shared view. */
type Props = { id: string; shared: Shared; isManager: boolean; asked: Asked[] }
export function SharedOnly({ id, shared, isManager, asked }: Props) {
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
      <AskedGoods goods={asked} />
      <SharedShipmentCard shipmentId={id} initial={shared} isLogisticsManager={isManager} />
    </div>
  )
}
