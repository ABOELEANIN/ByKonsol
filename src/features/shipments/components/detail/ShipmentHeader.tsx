import { kindOf } from '../../lib/goods'
import ShipmentActions from '../ShipmentActions'
import { colorOf, font, titleOf } from './look'

type Props = {
  id: string
  shipment: {
    module_code: string | null
    reference: string | null
    status: string | null
    is_request?: boolean | null
    asked_by_party?: boolean | null
    equipment?: string | null
  }
  description: string | null | undefined
}

/** The vendor of goods that come in, the customer of goods that go out */
const askedBy = (module: string | null) =>
  kindOf(module ?? '') === 'PO' ? 'CREATED BY THE VENDOR' : 'CREATED BY THE CUSTOMER'

/** Module, reference and state of a shipment, with what can be done with it. */
export function ShipmentHeader({ id, shipment, description }: Props) {
  const color = colorOf(shipment.module_code)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <span
              style={{
                fontFamily: font,
                fontSize: 13,
                color,
                border: `1px solid ${color}44`,
                borderRadius: 4,
                padding: '3px 9px',
                background: `${color}12`,
              }}
            >
              {shipment.module_code}
            </span>
            <span
              style={{
                fontFamily: font,
                fontWeight: 900,
                fontSize: 18,
                color: 'var(--byk-text)',
                letterSpacing: '0.03em',
              }}
            >
              {titleOf(shipment.reference, id)}
            </span>
          </div>
          {shipment.equipment && (
            <div
              translate="no"
              style={{ fontFamily: font, fontSize: 14, fontWeight: 700, color: 'var(--byk-sub)', marginBottom: 4 }}
            >
              {shipment.equipment}
            </div>
          )}
          <div
            style={{
              fontFamily: font,
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            {shipment.is_request && <span>SHIPPING REQUEST</span>}
            {shipment.asked_by_party && <span aria-hidden> · </span>}
            {shipment.asked_by_party && <span>{askedBy(shipment.module_code)}</span>}
            {shipment.is_request && <span aria-hidden> · </span>}
            {shipment.status}
          </div>
          {description && (
            <div style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-sub)', marginTop: 4 }}>{description}</div>
          )}
        </div>
        <ShipmentActions
          {...{ shipmentId: id, currentStatus: shipment.status ?? '', request: !!shipment.is_request }}
        />
      </div>

      <div
        style={{
          height: 1,
          background: `linear-gradient(90deg,${color},#4754E8,#8844F5)`,
          marginBottom: 20,
          opacity: 0.4,
        }}
      />
    </>
  )
}
